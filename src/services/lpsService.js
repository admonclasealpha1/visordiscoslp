import { collection, doc, getDoc, getDocs } from 'firebase/firestore'
import { db } from './firebase'

// READ ONLY. This mirrors the structure used by the original app:
//   - own records:      users/{viewerUid}/lps/{lpId}
//   - shared records:   users/{viewerUid}/shared_library/{ownerUid__lpId} -> users/{ownerUid}/lps/{lpId}
// No top-level `lps` records are used here: that collection is not owned by a user and
// would mix collections. Only the authenticated user's own records and their own shared refs are loaded.

function normalizeText(value) {
  return (value ?? '').toString().trim()
}

function normalizeFormat(format, rpm) {
  const f = normalizeText(format).toLowerCase()
  const r = normalizeText(rpm).toLowerCase()
  if (f.includes('cassette') || f.includes('casete') || f.includes('tape') || f.includes('kct')) return 'Cassette'
  if (f.includes('cd') || f.includes('compact disc') || f.includes('disco compacto')) return 'CD'
  if (
    f.includes('vinilo') || f.includes('vinyl') || f === 'lp' || f.includes('long play') ||
    f.includes('larga duración') || f.includes('larga duracion') || f.includes('33') || f.includes('45') || f.includes('rpm')
  ) return 'Vinilo Long Play'
  if (r.includes('33') || r.includes('45') || r.includes('78') || r.includes('rpm')) return 'Vinilo Long Play'
  if (!f) return 'Sin formato'
  if (f.includes('disco')) return 'Vinilo Long Play'
  return 'Sin formato'
}

function normalizeGenre(genre) {
  return normalizeText(genre) || 'Sin género'
}

function pickCover(item) {
  return (
    normalizeText(item.coverFrontUrl) ||
    normalizeText(item.coverUrl) ||
    normalizeText(item.sideAUrl) ||
    normalizeText(item.sideBUrl) ||
    normalizeText(item.coverBackUrl) ||
    ''
  )
}

function isPermissionError(e) {
  const code = (e?.code || '').toString()
  const msg = (e?.message || '').toString().toLowerCase()
  return code === 'permission-denied' || code === 'firestore/permission-denied' || msg.includes('missing or insufficient permissions')
}

export function mapLp(docSnap, extra = {}) {
  const d = typeof docSnap?.data === 'function' ? (docSnap.data() || {}) : (docSnap || {})
  const sourceId = docSnap?.id || d.id || ''
  const id = normalizeText(extra.id) || sourceId
  const format = normalizeFormat(d.format, d.rpm)
  const genre = normalizeGenre(d.genre)
  const code = normalizeText(d.locationCode) || normalizeText(d.catalogNumber) || normalizeText(d.number) || id
  const sourceOwnerUid = normalizeText(extra.sharedSourceOwnerUid) || normalizeText(extra.ownerUid)
  const sourceLpId = normalizeText(extra.sharedSourceLpId) || id

  return {
    id,
    code,
    title: normalizeText(d.album) || 'Álbum sin título',
    artist: normalizeText(d.artist) || 'Artista no definido',
    genre,
    subgenre: normalizeText(d.subgenre),
    format,
    formatRaw: normalizeText(d.format),
    rpm: normalizeText(d.rpm),
    year: normalizeText(d.year),
    country: normalizeText(d.country),
    label: normalizeText(d.label),
    catalogNumber: normalizeText(d.catalogNumber),
    barcode: normalizeText(d.barcode),
    matrixRunout: normalizeText(d.matrixRunout),
    edition: normalizeText(d.edition),
    vinylColor: normalizeText(d.vinylColor),
    weight: normalizeText(d.weight),
    coverState: normalizeText(d.coverState),
    recordState: normalizeText(d.recordState),
    locationCode: normalizeText(d.locationCode),
    physicalLocation: normalizeText(d.location) || normalizeText(d.physicalLocation),
    collectionName: normalizeText(d.collectionName),
    collectionId: normalizeText(d.collectionId),
    notes: normalizeText(d.notes),
    informationSource: normalizeText(d.informationSource),
    coverFrontUrl: normalizeText(d.coverFrontUrl) || normalizeText(d.coverUrl),
    coverBackUrl: normalizeText(d.coverBackUrl),
    sideAUrl: normalizeText(d.sideAUrl),
    sideBUrl: normalizeText(d.sideBUrl),
    innerSleeveUrl: normalizeText(d.innerSleeveUrl),
    extraImages: Array.isArray(d.extraImages) ? d.extraImages : [],
    tracks: Array.isArray(d.tracks) ? d.tracks : [],
    coverUrl: pickCover(d),
    ownerUid: normalizeText(d.ownerUid) || normalizeText(extra.ownerUid),
    ownerEmail: normalizeText(d.ownerEmail) || normalizeText(extra.ownerEmail),
    isShared: !!extra.isShared,
    sharedSourceOwnerUid: sourceOwnerUid,
    sharedSourceLpId: sourceLpId,
    sharedLibraryId: normalizeText(extra.sharedLibraryId),
    shareRole: normalizeText(extra.shareRole),
    sharedByUid: normalizeText(extra.sharedByUid),
    sharedAt: extra.sharedAt || null,
    raw: d
  }
}

async function fetchSharedLps(viewerUid) {
  // READ ONLY. Only refs stored for the signed-in user. Each ref is resolved to the
  // original owner's LP, with a prefixed id so it never collides with an own record.
  const sharedRef = collection(db, 'users', viewerUid, 'shared_library')
  const sharedSnap = await getDocs(sharedRef)
  const refs = sharedSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() || {}) }))
    .filter((r) => normalizeText(r.ownerUid) && normalizeText(r.lpId))

  const resolved = await Promise.all(refs.map(async (r) => {
    const sourceOwnerUid = normalizeText(r.ownerUid)
    const lpId = normalizeText(r.lpId)
    try {
      const sourceRef = doc(db, 'users', sourceOwnerUid, 'lps', lpId)
      const sourceSnap = await getDoc(sourceRef)
      if (!sourceSnap.exists()) return null
      return mapLp(sourceSnap, {
        id: `shared__${sourceOwnerUid}__${lpId}`,
        ownerUid: sourceOwnerUid,
        ownerEmail: r.ownerEmail || '',
        isShared: true,
        sharedSourceOwnerUid: sourceOwnerUid,
        sharedSourceLpId: lpId,
        sharedLibraryId: r.id,
        shareRole: r.role || 'collaborator',
        sharedByUid: r.sharedByUid || sourceOwnerUid,
        sharedAt: r.addedAt || r.acceptedAt || null
      })
    } catch (e) {
      // If rules don't allow reading a shared source, skip it. Never fall back to another collection.
      if (!isPermissionError(e)) console.warn('No se pudo leer LP compartido', sourceOwnerUid, lpId, e?.code || e)
      return null
    }
  }))

  return resolved.filter(Boolean)
}

export async function fetchAllLps(owner = {}) {
  // READ ONLY. Only the authenticated user's own collection + their shared refs.
  const viewerUid = owner.uid
  const viewerEmail = owner.email || ''
  if (!viewerUid) return []

  const ownRef = collection(db, 'users', viewerUid, 'lps')
  const ownSnap = await getDocs(ownRef)
  const own = ownSnap.docs.map((d) => mapLp(d, {
    ownerUid: viewerUid,
    ownerEmail: viewerEmail,
    isShared: false,
    sharedSourceOwnerUid: viewerUid,
    sharedSourceLpId: d.id
  }))

  let shared = []
  try {
    shared = await fetchSharedLps(viewerUid)
  } catch (e) {
    if (!isPermissionError(e)) console.warn('No se pudieron cargar LPs compartidos', e)
  }

  // Concatenate, do not merge by id: own ids and shared__ ids are different namespaces.
  const items = [...own, ...shared]
  items.sort((a, b) => {
    const aa = a.artist.toLowerCase()
    const bb = b.artist.toLowerCase()
    if (aa !== bb) return aa.localeCompare(bb, 'es')
    return a.title.toLowerCase().localeCompare(b.title.toLowerCase(), 'es')
  })

  return items
}
