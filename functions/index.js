import { defineString } from 'firebase-functions/params'
import { OpenAI } from 'openai'
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https'
import { onDocumentWritten } from 'firebase-functions/v2/firestore'
import { initializeApp } from 'firebase-admin/app'
import { FieldPath, FieldValue, getFirestore } from 'firebase-admin/firestore'
import { getAuth } from 'firebase-admin/auth'

const OPENAI_API_KEY = defineString('OPENAI_API_KEY')
const MODEL = 'gpt-4o-mini'
const EMBEDDING_MODEL = 'text-embedding-3-small'
const SEARCH_INDEX_COLLECTION = process.env.SEMANTIC_SEARCH_COLLECTION || 'lp_search_index'
const MAX_CANDIDATES = Number(process.env.SEMANTIC_SEARCH_MAX_CANDIDATES || 200)
const MAX_RESULTS = Number(process.env.SEMANTIC_SEARCH_MAX_RESULTS || 10)
const MAX_EMBEDDING_CHARS = Number(process.env.SEMANTIC_SEARCH_MAX_CHARS || 4000)
const EMBEDDING_BATCH_SIZE = Number(process.env.SEMANTIC_SEARCH_BATCH_SIZE || 16)
const MIN_SCORE = Number(process.env.SEMANTIC_SEARCH_MIN_SCORE || 0.55)
const SHORT_QUERY_LEN = Number(process.env.SEMANTIC_SEARCH_SHORT_QUERY_LEN || 0)
const ANSWER_MODEL = process.env.SEMANTIC_SEARCH_ANSWER_MODEL || 'gpt-4o-mini'
const ANSWER_MAX_RESULTS = Number(process.env.SEMANTIC_SEARCH_ANSWER_MAX_RESULTS || 5)
const REINDEX_PAGE_SIZE = Number(process.env.SEMANTIC_REINDEX_PAGE_SIZE || 50)
const REINDEX_MAX_DOCS = Number(process.env.SEMANTIC_REINDEX_MAX_DOCS || 1000)
const REINDEX_MAX_RUNTIME_MS = Number(process.env.SEMANTIC_REINDEX_MAX_RUNTIME_MS || 420000)
const REINDEX_ADMIN_KEY = process.env.SEMANTIC_REINDEX_KEY || ''
const region = process.env.FUNCTIONS_REGION || 'us-central1'

const systemPrompt =
  'Eres un bibliotecario y catalogador experto en discos de vinilo. Extrae metadatos limpios y estructurados de la imagen.'

const extractionPrompt = `
Recibirás una o varias imágenes (carátula frontal/trasera y lados A/B del label). Usa toda la información combinada.
Devuelve un JSON compacto con esta estructura:
{
  "album": "",
  "artist": "",
  "label": "",
  "catalogNumber": "",
  "country": "",
  "year": "",
  "format": "",
  "rpm": "",
  "vinylColor": "",
  "weight": "",
  "barcode": "",
  "matrixRunout": "",
  "informationSource": "vision",
  "notes": "",
  "suggestedShelfCode": "",
  "searchQuery": "",
  "imageRoles": [
    { "index": 0, "role": "coverFront", "confidence": 0.0 }
  ],
  "tracks": [
    { "side": "A", "number": 1, "title": "", "duration": "", "composer": "", "trackNotes": "" }
  ]
}

Reglas:
- Usa texto exacto de la caratula o label cuando sea posible.
- Si detectas numeros de catalogo, pais, sello, año o RPM incluyelos.
- Lista cada cancion con su lado (A/B/1/2), numero, titulo, compositor y duracion si aparece.
- suggestedShelfCode: genera un codigo corto para ubicar fisicamente el LP combinando artista o sello y un numero (ej: BAR-001, COL-012).
- imageRoles: para cada imagen enviada, indica su rol. Usa index 0-based según el orden recibido. role debe ser uno de coverFront, coverBack, sideA, sideB, innerSleeve, unknown. confidence entre 0 y 1.
- searchQuery: redacta una consulta breve en español para búsqueda semántica (ej: "LPs con Beethoven, sello Philips, catálogo 68 51 045"). Usa artista, álbum, sello, país, año y/o obra destacada si se ve clara.
- Responde solo con el JSON, sin codigo adicional.`

const normalize = (value) =>
  (value || '')
    .toString()
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

const buildFingerprint = (payload = {}) => {
  const parts = [payload.artist, payload.album, payload.catalogNumber].map((v) => normalize(v))
  return parts.filter(Boolean).join('|')
}

const parseJsonSafe = (text = '') => {
  try {
    const cleaned = text.replace(/```json|```/g, '').trim()
    return JSON.parse(cleaned)
  } catch (err) {
    throw new Error('El modelo no devolvio un JSON valido.')
  }
}

initializeApp()
const db = getFirestore()
const adminAuth = getAuth()

const truncateText = (value) => {
  const text = (value || '').toString().trim()
  if (!text) return ''
  if (text.length <= MAX_EMBEDDING_CHARS) return text
  return text.slice(0, MAX_EMBEDDING_CHARS)
}

const buildSearchText = (doc = {}) => {
  const baseParts = [
    doc.album,
    doc.artist,
    doc.year,
    doc.country,
    doc.label,
    doc.catalogNumber,
    doc.edition,
    doc.notes,
    doc.format,
    doc.rpm,
    doc.vinylColor,
    doc.weight,
    doc.locationCode,
  ]
  const trackParts = Array.isArray(doc.tracks)
    ? doc.tracks
        .map((track) => {
          if (!track) return ''
          const parts = [
            track.side,
            track.number,
            track.title,
            track.composer,
            track.trackNotes,
            track.duration,
          ].filter(Boolean)
          return parts.join(' ')
        })
        .filter(Boolean)
    : []

  return truncateText([...baseParts, ...trackParts].filter(Boolean).join(' '))
}

const normalizeQuery = (value) =>
  (value || '')
    .toString()
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')

const applyShortQueryFilter = (docs = [], query) => {
  const norm = normalizeQuery(query)
  if (!norm) return docs
  return docs.filter((doc) => normalizeQuery(doc.searchText || '').includes(norm))
}

const cosineSimilarity = (a = [], b = []) => {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return null
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i += 1) {
    const av = Number(a[i]) || 0
    const bv = Number(b[i]) || 0
    dot += av * bv
    normA += av * av
    normB += bv * bv
  }
  if (!normA || !normB) return null
  return dot / (Math.sqrt(normA) * Math.sqrt(normB))
}

const stripSearchFields = (doc = {}) => {
  const { embedding, searchText, embeddingUpdatedAt, embeddingModel, embeddingDims, ...rest } = doc
  return rest
}

const parseBoolean = (value) => {
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') return value.toLowerCase() === 'true'
  return false
}

const hasImageUrls = (item = {}) =>
  Boolean(item.coverFrontUrl || item.sideAUrl || item.sideBUrl || item.coverBackUrl || item.innerSleeveUrl)

const dedupeResultsByLp = (items = []) => {
  const map = new Map()
  items.forEach((item) => {
    const key = item.lpId || item.id
    if (!key) return
    const existing = map.get(key)
    if (!existing) {
      map.set(key, item)
      return
    }
    const existingHasImages = hasImageUrls(existing)
    const incomingHasImages = hasImageUrls(item)
    if (incomingHasImages && !existingHasImages) {
      map.set(key, item)
      return
    }
    if (incomingHasImages === existingHasImages) {
      const existingScore = Number(existing.score) || 0
      const incomingScore = Number(item.score) || 0
      if (incomingScore > existingScore) {
        map.set(key, item)
      }
    }
  })
  return Array.from(map.values()).sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))
}

const runSemanticSearchLocal = async ({ query, ownerUid, limit, debug }) => {
  const pageSize = Math.min(Math.max(Number(limit) || 5, 1), MAX_RESULTS)
  const queryText = truncateText(query)
  const useShortQueryFilter = queryText.trim().length <= SHORT_QUERY_LEN
  const openai = new OpenAI({ apiKey: OPENAI_API_KEY.value() })

  const snapshot = await db
    .collection(SEARCH_INDEX_COLLECTION)
    .where('ownerUid', '==', ownerUid)
    .limit(MAX_CANDIDATES)
    .get()

  if (snapshot.empty) {
    return {
      results: [],
      debug: debug
        ? {
            minScore: MIN_SCORE,
            shortQueryLen: SHORT_QUERY_LEN,
            candidates: 0,
            totalDocs: 0,
            fallbackUsed: false,
          }
        : undefined,
    }
  }

  const docs = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))

  const queryEmbeddingResponse = await openai.embeddings.create({
    model: EMBEDDING_MODEL,
    input: queryText,
  })
  const queryEmbedding = queryEmbeddingResponse?.data?.[0]?.embedding
  if (!queryEmbedding) throw new Error('No se pudo generar embedding para la consulta.')

  const missing = []
  const readyDocs = []
  docs.forEach((doc) => {
    if (Array.isArray(doc.embedding) && doc.embedding.length) {
      readyDocs.push(doc)
      return
    }
    const searchText = doc.searchText || buildSearchText(doc)
    if (!searchText) return
    missing.push({ doc, searchText })
  })

  for (let i = 0; i < missing.length; i += EMBEDDING_BATCH_SIZE) {
    const slice = missing.slice(i, i + EMBEDDING_BATCH_SIZE)
    const inputs = slice.map((item) => item.searchText)
    const embeddingsResponse = await openai.embeddings.create({
      model: EMBEDDING_MODEL,
      input: inputs,
    })
    const embeddings = embeddingsResponse?.data?.map((item) => item.embedding) || []
    const batch = db.batch()
    slice.forEach((item, index) => {
      const embedding = embeddings[index]
      if (!embedding) return
      const docRef = db.collection(SEARCH_INDEX_COLLECTION).doc(item.doc.id)
      item.doc.embedding = embedding
      item.doc.searchText = item.doc.searchText || item.searchText
      batch.set(
        docRef,
        {
          embedding,
          embeddingModel: EMBEDDING_MODEL,
          embeddingDims: embedding.length,
          embeddingUpdatedAt: FieldValue.serverTimestamp(),
          searchText: item.doc.searchText,
        },
        { merge: true }
      )
      readyDocs.push(item.doc)
    })
    await batch.commit()
  }

  let candidates = useShortQueryFilter && !debug ? applyShortQueryFilter(readyDocs, queryText) : readyDocs
  if (!debug && useShortQueryFilter && candidates.length === 0) {
    candidates = readyDocs
  }

  const scoredAll = candidates
    .map((doc) => {
      const score = cosineSimilarity(queryEmbedding, doc.embedding)
      if (score === null) return null
      return { ...stripSearchFields(doc), id: doc.id, score }
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)

  const scoredFiltered = debug ? scoredAll : scoredAll.filter((item) => item.score >= MIN_SCORE)
  const fallbackUsed = !debug && scoredFiltered.length === 0 && scoredAll.length > 0
  const scoredSource = fallbackUsed ? scoredAll : scoredFiltered
  const deduped = dedupeResultsByLp(scoredSource)
  const scored = deduped.slice(0, pageSize)

  return {
    results: scored,
    debug: debug
      ? {
          minScore: MIN_SCORE,
          shortQueryLen: SHORT_QUERY_LEN,
          candidates: candidates.length,
          totalDocs: docs.length,
          fallbackUsed,
          deduped: deduped.length,
        }
      : undefined,
  }
}

const getLibraryDocId = (ownerUid, lpId) => `${ownerUid}__${lpId}`
const buildAccessibleLpId = (viewerUid, sourceOwnerUid, lpId) =>
  viewerUid === sourceOwnerUid ? lpId : `shared__${sourceOwnerUid}__${lpId}`
const getIndexDocId = (viewerUid, sourceOwnerUid, lpId) => `${viewerUid}_${sourceOwnerUid}_${lpId}`
const getViewerUidsForLp = (lpDoc = {}, ownerUid) =>
  Array.from(new Set([ownerUid, ...(Array.isArray(lpDoc.sharedWithUids) ? lpDoc.sharedWithUids : [])].filter(Boolean)))

const buildIndexPayloadFromLp = (lpDoc = {}, viewerUid, lpId, sourceOwnerUid = viewerUid) => {
  const fields = [
    'album',
    'artist',
    'year',
    'country',
    'label',
    'catalogNumber',
    'locationCode',
    'edition',
    'format',
    'rpm',
    'vinylColor',
    'weight',
    'notes',
    'fingerprint',
    'genre',
    'subgenre',
  ]
  const payload = {}
  fields.forEach((key) => {
    if (lpDoc[key] !== undefined && lpDoc[key] !== null && lpDoc[key] !== '') {
      payload[key] = lpDoc[key]
    }
  })
  const coverFront = lpDoc.coverFrontUrl || lpDoc.coverImageUrl
  if (coverFront) payload.coverFrontUrl = coverFront
  if (lpDoc.coverBackUrl) payload.coverBackUrl = lpDoc.coverBackUrl
  if (lpDoc.sideAUrl) payload.sideAUrl = lpDoc.sideAUrl
  if (lpDoc.sideBUrl) payload.sideBUrl = lpDoc.sideBUrl
  if (lpDoc.innerSleeveUrl) payload.innerSleeveUrl = lpDoc.innerSleeveUrl
  payload.ownerUid = viewerUid
  payload.lpId = buildAccessibleLpId(viewerUid, sourceOwnerUid, lpId)
  payload.sourceOwnerUid = sourceOwnerUid
  payload.sourceLpId = lpId
  payload.lpRefPath = `users/${sourceOwnerUid}/lps/${lpId}`
  payload.tracks = Array.isArray(lpDoc.tracks) ? lpDoc.tracks : []
  payload.searchText = buildSearchText({ ...lpDoc, tracks: payload.tracks })
  payload.createdAt = lpDoc.createdAt || FieldValue.serverTimestamp()
  payload.updatedAt = lpDoc.updatedAt || FieldValue.serverTimestamp()
  return payload
}

const ensureAuth = (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Debes iniciar sesión.')
  }
  return request.auth.uid
}

const normalizeEmail = (email) => (email || '').toString().trim().toLowerCase()

const syncSearchIndexForViewers = async ({ sourceOwnerUid, lpId, lpData, viewerUids, removedViewerUids = [] }) => {
  const uniqueViewers = Array.from(new Set((viewerUids || []).filter(Boolean)))
  const uniqueRemoved = Array.from(new Set((removedViewerUids || []).filter(Boolean)))

  if (uniqueRemoved.length) {
    await Promise.all(
      uniqueRemoved.map((viewerUid) =>
        db.collection(SEARCH_INDEX_COLLECTION).doc(getIndexDocId(viewerUid, sourceOwnerUid, lpId)).delete().catch(() => null)
      )
    )
  }

  if (!lpData || !uniqueViewers.length) return

  const payloads = uniqueViewers.map((viewerUid) => ({
    viewerUid,
    payload: buildIndexPayloadFromLp(lpData, viewerUid, lpId, sourceOwnerUid),
  }))

  const indexRefs = payloads.map((item) =>
    db.collection(SEARCH_INDEX_COLLECTION).doc(getIndexDocId(item.viewerUid, sourceOwnerUid, lpId))
  )
  const existingSnaps = await db.getAll(...indexRefs)
  const needsEmbedding = payloads.some((item, index) => {
    const existing = existingSnaps[index]?.data() || {}
    const hasEmbedding = Array.isArray(existing.embedding) && existing.embedding.length
    return item.payload.searchText && (!hasEmbedding || (existing.searchText || '') !== item.payload.searchText)
  })

  let embedding = null
  if (needsEmbedding && payloads[0]?.payload?.searchText) {
    try {
      const openai = new OpenAI({ apiKey: OPENAI_API_KEY.value() })
      const response = await openai.embeddings.create({
        model: EMBEDDING_MODEL,
        input: payloads[0].payload.searchText,
      })
      embedding = response?.data?.[0]?.embedding || null
    } catch (err) {
      console.error('syncSearchIndexForViewers embedding error', err)
    }
  }

  const batch = db.batch()
  payloads.forEach((item, index) => {
    const docRef = indexRefs[index]
    const existing = existingSnaps[index]?.data() || {}
    const nextPayload = { ...item.payload }
    if (embedding && nextPayload.searchText) {
      nextPayload.embedding = embedding
      nextPayload.embeddingModel = EMBEDDING_MODEL
      nextPayload.embeddingDims = embedding.length
      nextPayload.embeddingUpdatedAt = FieldValue.serverTimestamp()
    } else if (Array.isArray(existing.embedding) && existing.embedding.length) {
      nextPayload.embedding = existing.embedding
      nextPayload.embeddingModel = existing.embeddingModel || EMBEDDING_MODEL
      nextPayload.embeddingDims = existing.embeddingDims || existing.embedding.length
      nextPayload.embeddingUpdatedAt = existing.embeddingUpdatedAt || FieldValue.serverTimestamp()
    }
    batch.set(docRef, nextPayload, { merge: true })
  })
  await batch.commit()
}

export const sendLpShareInvite = onCall({ region }, async (request) => {
  const ownerUid = ensureAuth(request)
  const email = normalizeEmail(request.data?.email)
  const lpId = (request.data?.lpId || '').toString().trim()

  if (!email) throw new HttpsError('invalid-argument', 'Debes indicar un email válido.')
  if (!lpId) throw new HttpsError('invalid-argument', 'Falta el LP a compartir.')

  const ownerRecord = await adminAuth.getUser(ownerUid)
  if (normalizeEmail(ownerRecord.email) === email) {
    throw new HttpsError('failed-precondition', 'No puedes compartir el LP contigo mismo.')
  }

  const lpRef = db.collection('users').doc(ownerUid).collection('lps').doc(lpId)
  const lpSnap = await lpRef.get()
  if (!lpSnap.exists) throw new HttpsError('not-found', 'LP no encontrado.')
  const lpData = lpSnap.data() || {}

  let targetRecord
  try {
    targetRecord = await adminAuth.getUserByEmail(email)
  } catch (err) {
    throw new HttpsError('not-found', 'No existe un usuario registrado con ese email.')
  }
  const targetUid = targetRecord.uid
  await db
    .collection('users')
    .doc(targetUid)
    .set(
      {
        email: targetRecord.email || email,
        emailLower: email,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    )

  if ((lpData.sharedWithUids || []).includes(targetUid)) {
    throw new HttpsError('already-exists', 'Ese usuario ya tiene acceso a este LP.')
  }

  const existingInvite = await db
    .collection('lp_share_invites')
    .where('ownerUid', '==', ownerUid)
    .where('targetUid', '==', targetUid)
    .where('lpId', '==', lpId)
    .where('status', '==', 'pending')
    .limit(1)
    .get()

  if (!existingInvite.empty) {
    throw new HttpsError('already-exists', 'Ya existe una invitación pendiente para este LP.')
  }

  const inviteRef = db.collection('lp_share_invites').doc()
  await inviteRef.set({
    ownerUid,
    ownerEmail: ownerRecord.email || '',
    targetUid,
    targetEmail: targetRecord.email || email,
    targetEmailLower: email,
    lpId,
    album: lpData.album || '',
    artist: lpData.artist || '',
    coverFrontUrl: lpData.coverFrontUrl || lpData.coverImageUrl || '',
    status: 'pending',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  })

  return { ok: true, inviteId: inviteRef.id }
})

export const acceptLpShareInvite = onCall({ region }, async (request) => {
  const targetUid = ensureAuth(request)
  const inviteId = (request.data?.inviteId || '').toString().trim()
  if (!inviteId) throw new HttpsError('invalid-argument', 'Falta la invitación.')

  const inviteRef = db.collection('lp_share_invites').doc(inviteId)
  const inviteSnap = await inviteRef.get()
  if (!inviteSnap.exists) throw new HttpsError('not-found', 'Invitación no encontrada.')

  const invite = inviteSnap.data() || {}
  if (invite.targetUid !== targetUid) {
    throw new HttpsError('permission-denied', 'Esta invitación no pertenece al usuario actual.')
  }
  if (invite.status === 'accepted') {
    return { ok: true, alreadyAccepted: true }
  }
  if (invite.status !== 'pending') {
    throw new HttpsError('failed-precondition', 'La invitación ya fue procesada.')
  }

  const lpRef = db.collection('users').doc(invite.ownerUid).collection('lps').doc(invite.lpId)
  const lpSnap = await lpRef.get()
  if (!lpSnap.exists) throw new HttpsError('not-found', 'El LP compartido ya no existe.')
  const lpData = lpSnap.data() || {}

  const targetRecord = await adminAuth.getUser(targetUid)
  const sharedLibraryRef = db
    .collection('users')
    .doc(targetUid)
    .collection('shared_library')
    .doc(getLibraryDocId(invite.ownerUid, invite.lpId))

  const batch = db.batch()
  batch.set(
    sharedLibraryRef,
    {
      ownerUid: invite.ownerUid,
      ownerEmail: invite.ownerEmail || '',
      lpId: invite.lpId,
      role: 'collaborator',
      sharedByUid: invite.ownerUid,
      addedAt: FieldValue.serverTimestamp(),
      acceptedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  )
  batch.update(inviteRef, {
    status: 'accepted',
    respondedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  })
  batch.update(lpRef, {
    sharedWithUids: FieldValue.arrayUnion(targetUid),
    sharedMembers: FieldValue.arrayUnion({
      uid: targetUid,
      email: targetRecord.email || invite.targetEmail || '',
    }),
    updatedAt: FieldValue.serverTimestamp(),
  })
  await batch.commit()

  try {
    await syncSearchIndexForViewers({
      sourceOwnerUid: invite.ownerUid,
      lpId: invite.lpId,
      lpData: {
        ...lpData,
        sharedWithUids: Array.from(new Set([...(lpData.sharedWithUids || []), targetUid])),
      },
      viewerUids: getViewerUidsForLp(
        {
          ...lpData,
          sharedWithUids: Array.from(new Set([...(lpData.sharedWithUids || []), targetUid])),
        },
        invite.ownerUid
      ),
    })
  } catch (err) {
    console.error('acceptLpShareInvite sync error', err)
  }

  return { ok: true }
})

export const rejectLpShareInvite = onCall({ region }, async (request) => {
  const targetUid = ensureAuth(request)
  const inviteId = (request.data?.inviteId || '').toString().trim()
  if (!inviteId) throw new HttpsError('invalid-argument', 'Falta la invitación.')

  const inviteRef = db.collection('lp_share_invites').doc(inviteId)
  const inviteSnap = await inviteRef.get()
  if (!inviteSnap.exists) throw new HttpsError('not-found', 'Invitación no encontrada.')
  const invite = inviteSnap.data() || {}
  if (invite.targetUid !== targetUid) {
    throw new HttpsError('permission-denied', 'Esta invitación no pertenece al usuario actual.')
  }
  if (invite.status !== 'pending') {
    throw new HttpsError('failed-precondition', 'La invitación ya fue procesada.')
  }

  await inviteRef.update({
    status: 'rejected',
    respondedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  })

  return { ok: true }
})

export const visionExtract = onRequest(
  { cors: ['*'], timeoutSeconds: 120, memory: '512MiB' },
  async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*')
    res.set('Access-Control-Allow-Methods', 'POST, OPTIONS')
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    if (req.method === 'OPTIONS') {
      res.status(204).send('')
      return
    }
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Método no permitido' })
      return
    }
    try {
      const { imageDataUrl, imageDataUrls } = req.body || {}
      const images = Array.isArray(imageDataUrls)
        ? imageDataUrls.filter(Boolean)
        : imageDataUrl
          ? [imageDataUrl]
          : []
      if (images.length > 3) {
        res.status(400).json({ error: 'Máximo 3 imágenes por solicitud.' })
        return
      }
      if (!images.length) {
        res.status(400).json({ error: 'Faltan imagenes. Envía imageDataUrl o imageDataUrls (array) en base64.' })
        return
      }

      const openai = new OpenAI({ apiKey: OPENAI_API_KEY.value() })

      const completion = await openai.chat.completions.create({
        model: MODEL,
        temperature: 0.2,
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: [{ type: 'text', text: extractionPrompt }].concat(
              images.map((url) => ({ type: 'image_url', image_url: { url } }))
            ),
          },
        ],
      })

      const usage = completion?.usage || {}
      console.log(
        JSON.stringify({
          event: 'visionExtract.usage',
          total_tokens: usage.total_tokens,
          prompt_tokens: usage.prompt_tokens,
          completion_tokens: usage.completion_tokens,
          images: images.length,
        })
      )

      const content = completion?.choices?.[0]?.message?.content
      if (!content) throw new Error('OpenAI no devolvió contenido util.')

      const parsed = parseJsonSafe(content)
      const enriched = {
        ...parsed,
        informationSource: parsed.informationSource || 'vision',
        fingerprint: buildFingerprint(parsed),
      }
      res.json({ result: enriched })
    } catch (err) {
      console.error('visionExtract error', err)
      res.status(500).json({ error: err.message || 'Fallo en visionExtract' })
    }
  }
)

export const semanticSearchProxy = onRequest({ cors: ['*'], region, timeoutSeconds: 120 }, async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*')
  res.set('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') {
    res.status(204).send('')
    return
  }

  const isGet = req.method === 'GET'
  const bodyQuery = req.body?.query
  const rawQuery = isGet ? req.query.q || req.query.query : bodyQuery
  const query = Array.isArray(rawQuery) ? rawQuery.join(' ') : rawQuery
  const ownerUid = isGet ? req.query.ownerUid : req.body?.ownerUid
  const limit = isGet ? req.query.limit : req.body?.limit
  const debug = parseBoolean(isGet ? req.query.debug : req.body?.debug)

  if (!query || typeof query !== 'string') {
    if (isGet) {
      res.status(200).json({ message: 'Usa ?q=tu consulta&ownerUid=... o POST { query, ownerUid, limit }' })
      return
    }
    res.status(400).json({ error: 'Falta query (string)' })
    return
  }

  if (!ownerUid || typeof ownerUid !== 'string') {
    res.status(400).json({ error: 'Falta ownerUid (string)' })
    return
  }

  if (!isGet && req.method !== 'POST') {
    res.status(405).json({ error: 'Método no permitido' })
    return
  }

  try {
    const { results, debug: debugInfo } = await runSemanticSearchLocal({ query, ownerUid, limit, debug })
    res.json({
      results,
      total: results.length,
      source: 'local',
      debug: debugInfo,
    })
  } catch (err) {
    console.error('semanticSearchProxy exception', err)
    res.status(500).json({ error: err.message || 'Error en semanticSearchProxy' })
  }
})

export const semanticSearchAnswer = onRequest(
  { cors: ['*'], region, timeoutSeconds: 120 },
  async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*')
    res.set('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    if (req.method === 'OPTIONS') {
      res.status(204).send('')
      return
    }
    if (req.method !== 'POST' && req.method !== 'GET') {
      res.status(405).json({ error: 'Método no permitido' })
      return
    }

    const isGet = req.method === 'GET'
    const rawQuery = isGet ? req.query.q || req.query.query : req.body?.query
    const query = Array.isArray(rawQuery) ? rawQuery.join(' ') : rawQuery
    const ownerUid = isGet ? req.query.ownerUid : req.body?.ownerUid
    const limit = isGet ? req.query.limit : req.body?.limit
    const debug = parseBoolean(isGet ? req.query.debug : req.body?.debug)

    if (!query || typeof query !== 'string') {
      res.status(400).json({ error: 'Falta query (string)' })
      return
    }
    if (!ownerUid || typeof ownerUid !== 'string') {
      res.status(400).json({ error: 'Falta ownerUid (string)' })
      return
    }

    try {
      const { results, debug: debugInfo } = await runSemanticSearchLocal({ query, ownerUid, limit, debug })
      if (!results.length) {
        res.json({
          answer: `No encontré coincidencias para "${query}" en tu colección.`,
          results: [],
          total: 0,
          source: 'local',
          debug: debugInfo,
        })
        return
      }

      const candidates = results.slice(0, ANSWER_MAX_RESULTS).map((item) => ({
        id: item.id,
        album: item.album || '',
        artist: item.artist || '',
        year: item.year || '',
        label: item.label || '',
        catalogNumber: item.catalogNumber || '',
        country: item.country || '',
        score: item.score,
        tracks: Array.isArray(item.tracks)
          ? item.tracks.map((track) => ({
              side: track.side || '',
              number: track.number || '',
              title: track.title || '',
              composer: track.composer || '',
            }))
          : [],
      }))

      const system = `
Eres un asistente experto en catálogos de vinilos.
Responde SOLO con información de los candidatos proporcionados.
Sé conservador: si un LP no está claramente relacionado, no lo incluyas.
Devuelve un JSON con esta estructura:
{
  "answer": "respuesta en español, breve y organizada",
  "selectedIds": ["id1","id2"],
  "matchingTracks": {
    "id1": ["titulo track 1", "titulo track 2"]
  }
}
Si no hay coincidencias, responde con selectedIds vacío y una respuesta que lo indique.
`

      const user = `
Pregunta: "${query}"
Candidatos:
${JSON.stringify(candidates)}
`

      const openai = new OpenAI({ apiKey: OPENAI_API_KEY.value() })
      let answerPayload = null
      try {
        const completion = await openai.chat.completions.create({
          model: ANSWER_MODEL,
          temperature: 0.2,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        })
        const content = completion?.choices?.[0]?.message?.content || ''
        answerPayload = parseJsonSafe(content)
      } catch (err) {
        console.error('semanticSearchAnswer parse error', err)
      }

      if (!answerPayload || !Array.isArray(answerPayload.selectedIds)) {
        res.json({
          answer: `Resultados relacionados para "${query}".`,
          results,
          total: results.length,
          source: 'local',
          debug: debugInfo,
        })
        return
      }

      const selectedSet = new Set(answerPayload.selectedIds || [])
      const matchingTracks = answerPayload.matchingTracks || {}
      const filtered = results
        .filter((item) => selectedSet.has(item.id))
        .map((item) => ({
          ...item,
          matchingTracks: Array.isArray(matchingTracks[item.id]) ? matchingTracks[item.id] : [],
        }))

      res.json({
        answer: answerPayload.answer || `Resultados relacionados para "${query}".`,
        results: filtered,
        total: filtered.length,
        source: 'local',
        debug: debugInfo,
      })
    } catch (err) {
      console.error('semanticSearchAnswer exception', err)
      res.status(500).json({ error: err.message || 'Error en semanticSearchAnswer' })
    }
  }
)

export const semanticSearchReindex = onRequest(
  { cors: ['*'], region, timeoutSeconds: 540, memory: '512MiB' },
  async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*')
    res.set('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Reindex-Key')
    if (req.method === 'OPTIONS') {
      res.status(204).send('')
      return
    }
    if (req.method !== 'POST' && req.method !== 'GET') {
      res.status(405).json({ error: 'Método no permitido' })
      return
    }

    const requestKey = req.headers['x-reindex-key'] || req.query.key || req.body?.key
    if (REINDEX_ADMIN_KEY && requestKey !== REINDEX_ADMIN_KEY) {
      res.status(403).json({ error: 'No autorizado' })
      return
    }

    const ownerUid = req.method === 'GET' ? req.query.ownerUid : req.body?.ownerUid
    if (!ownerUid || typeof ownerUid !== 'string') {
      res.status(400).json({ error: 'Falta ownerUid (string)' })
      return
    }

    const force = parseBoolean(req.method === 'GET' ? req.query.force : req.body?.force)
    const limit = Math.min(Math.max(Number(req.method === 'GET' ? req.query.limit : req.body?.limit) || REINDEX_MAX_DOCS, 1), REINDEX_MAX_DOCS)
    const startCursor = req.method === 'GET' ? req.query.cursor : req.body?.cursor

    const openai = new OpenAI({ apiKey: OPENAI_API_KEY.value() })
    const startedAt = Date.now()

    let processed = 0
    let synced = 0
    let embedded = 0
    let skipped = 0
    let errors = 0
    let lastDoc = startCursor || null
    let done = false

    while (!done && Date.now() - startedAt < REINDEX_MAX_RUNTIME_MS && processed < limit) {
      const remaining = limit - processed
      const pageSize = Math.min(REINDEX_PAGE_SIZE, remaining)
      let query = db
        .collection('users')
        .doc(ownerUid)
        .collection('lps')
        .orderBy(FieldPath.documentId())
        .limit(pageSize)
      if (lastDoc) {
        query = query.startAfter(lastDoc)
      }

      const snapshot = await query.get()
      if (snapshot.empty) {
        done = true
        break
      }

      processed += snapshot.size
      lastDoc = snapshot.docs[snapshot.docs.length - 1].id
      if (snapshot.size < pageSize) {
        done = true
      }

      const payloads = snapshot.docs.map((docSnap) => ({
        id: getIndexDocId(ownerUid, ownerUid, docSnap.id),
        payload: buildIndexPayloadFromLp(docSnap.data(), ownerUid, docSnap.id, ownerUid),
      }))

      const indexRefs = payloads.map((item) => db.collection(SEARCH_INDEX_COLLECTION).doc(item.id))
      const existingSnaps = await db.getAll(...indexRefs)
      const existingMap = new Map(existingSnaps.map((snap) => [snap.id, snap.data() || {}]))

      const toEmbed = []
      payloads.forEach((item) => {
        if (!item.payload.searchText) {
          skipped += 1
          return
        }
        const existing = existingMap.get(item.id)
        const hasEmbedding = Array.isArray(existing?.embedding) && existing.embedding.length
        const searchTextChanged = (existing?.searchText || '') !== item.payload.searchText
        if (force || !hasEmbedding || searchTextChanged) {
          toEmbed.push({ id: item.id, searchText: item.payload.searchText })
        } else {
          skipped += 1
        }
      })

      const batch = db.batch()
      payloads.forEach((item) => {
        const docRef = db.collection(SEARCH_INDEX_COLLECTION).doc(item.id)
        batch.set(docRef, item.payload, { merge: true })
      })
      await batch.commit()
      synced += payloads.length

      for (let i = 0; i < toEmbed.length; i += EMBEDDING_BATCH_SIZE) {
        const slice = toEmbed.slice(i, i + EMBEDDING_BATCH_SIZE)
        try {
          const inputs = slice.map((item) => item.searchText)
          const embeddingsResponse = await openai.embeddings.create({
            model: EMBEDDING_MODEL,
            input: inputs,
          })
          const embeddings = embeddingsResponse?.data?.map((item) => item.embedding) || []
          const batch = db.batch()
          slice.forEach((item, index) => {
            const embedding = embeddings[index]
            if (!embedding) return
            const docRef = db.collection(SEARCH_INDEX_COLLECTION).doc(item.id)
            batch.set(
              docRef,
              {
                embedding,
                embeddingModel: EMBEDDING_MODEL,
                embeddingDims: embedding.length,
                embeddingUpdatedAt: FieldValue.serverTimestamp(),
                searchText: item.searchText,
              },
              { merge: true }
            )
            embedded += 1
          })
          await batch.commit()
        } catch (err) {
          console.error('semanticSearchReindex batch error', err)
          errors += slice.length
        }
      }
    }

    res.json({
      processed,
      synced,
      embedded,
      skipped,
      errors,
      done,
      nextCursor: done ? null : lastDoc,
      source: 'local',
    })
  }
)

export const mirrorLpToSearchIndex = onDocumentWritten(
  { document: 'users/{uid}/lps/{lpId}', region },
  async (event) => {
    const ownerUid = event.params?.uid
    const lpId = event.params?.lpId
    if (!ownerUid || !lpId) return
    const beforeData = event.data?.before?.exists ? event.data.before.data() || {} : {}
    const afterExists = event.data?.after?.exists
    const beforeViewers = getViewerUidsForLp(beforeData, ownerUid)

    if (!afterExists) {
      await syncSearchIndexForViewers({
        sourceOwnerUid: ownerUid,
        lpId,
        lpData: null,
        viewerUids: [],
        removedViewerUids: beforeViewers,
      })

      const removalBatch = db.batch()
      beforeViewers
        .filter((viewerUid) => viewerUid !== ownerUid)
        .forEach((viewerUid) => {
          removalBatch.delete(db.collection('users').doc(viewerUid).collection('shared_library').doc(getLibraryDocId(ownerUid, lpId)))
        })
      await removalBatch.commit()
      return
    }

    const lpData = event.data.after.data() || {}
    const afterViewers = getViewerUidsForLp(lpData, ownerUid)
    const removedViewers = beforeViewers.filter((viewerUid) => !afterViewers.includes(viewerUid))

    await syncSearchIndexForViewers({
      sourceOwnerUid: ownerUid,
      lpId,
      lpData,
      viewerUids: afterViewers,
      removedViewerUids: removedViewers,
    })
  }
)
