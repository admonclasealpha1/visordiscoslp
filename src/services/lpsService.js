import { useLpStore } from '@/stores/lp'
import { identifyFormat } from './lpFields'

function normalizeText(value) {
  return (value ?? '').toString().trim()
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

export function mapLp(docSnap, extra = {}) {
  const d = typeof docSnap?.data === 'function' ? (docSnap.data() || {}) : (docSnap || {})
  const sourceId = docSnap?.id || d.id || ''
  const id = normalizeText(extra.id) || sourceId
  const format = identifyFormat(d.format) || normalizeText(d.format) || 'Sin formato'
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
    locationColor: normalizeText(d.locationColor),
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

export async function fetchAllLps(owner = {}) {
  if (!owner.uid) return []
  const records = await useLpStore().fetchAccessibleLps()
  return records.map(lp => mapLp(lp, {
    ...lp,
    ownerEmail: lp.isShared ? lp.ownerEmail : owner.email,
  }))
}
