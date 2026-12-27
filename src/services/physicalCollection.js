import { pendingCleanups, reconcilePhotos, saveWithPhotos } from './collectionPhotos'
export { compressPhoto as preparePhoto } from './collectionPhotos'
import { openDB } from 'idb'
import { auth, db, storage, collectionDemo } from './firebase'
import { conflict, pullCollection, pushCollection, sameCollection } from './collectionSync'

export const syncEnabled = collectionDemo || import.meta.env.VITE_PHYSICAL_SYNC === 'true'

// La sincronización utiliza una caché independiente del original previo a la migración.
const database = openDB('discolp-physical', 1, {
  upgrade(db) { db.createObjectStore('collections') },
})

function storageKey(uid) {
  if (!uid || auth.currentUser?.uid !== uid) throw new Error('Sesión inválida')
  return syncEnabled ? [db.app.options.projectId, uid] : uid
}

// Algunos navegadores privados aceptan bytes en IndexedDB pero no Blob.
// Mantener legibles tanto el registro histórico como la representación alternativa.
function mapPhotos(data, convert) {
  if (!data) return data
  return {
    ...data, photo: convert(data.photo),
    rooms: data.rooms.map(room => ({ ...room, photos: (room.photos || []).map(convert) })),
    devices: data.devices.map(device => ({ ...device, photo: convert(device.photo) })),
  }
}
const decodePhoto = value => value instanceof ArrayBuffer ? new Blob([value], { type: 'image/webp' }) : value

export async function cachedCollection(uid) {
  const key = storageKey(uid)
  return mapPhotos(await (await database).get('collections', key), decodePhoto)
}

async function cache(uid, data) {
  try {
    return await writeCache(uid, data)
  } catch (error) {
    if (!['UnknownError', 'DataCloneError'].includes(error.name)) throw error
    const photos = new Map()
    mapPhotos(data, value => {
      if (value instanceof Blob) photos.set(value, null)
    })
    if (!photos.size) throw error
    for (const photo of photos.keys()) photos.set(photo, await photo.arrayBuffer())
    const encoded = mapPhotos(data, value => photos.get(value) ?? value)
    return mapPhotos(await writeCache(uid, encoded), decodePhoto)
  }
}

async function writeCache(uid, data) {
  const key = storageKey(uid)
  const tx = (await database).transaction('collections', 'readwrite')
  const previous = await tx.store.get(key)
  if ((previous?.revision ?? 0) !== data.revision) throw conflict()
  const next = { ...data, revision: data.revision + 1 }
  await Promise.all([tx.store.put(next, key), tx.done])
  return next
}

export async function loadCollection(uid) {
  const local = await cachedCollection(uid) ?? { revision: 0, rooms: [], devices: [] }
  if (!syncEnabled) return local
  // Tomar la cola antes de consultar la versión vigente. Si hay trabajos
  // pendientes, verificar todas las referencias con el servidor, sin caché.
  const jobs = await pendingCleanups(storage, uid)
  const next = await pullCollection(db, uid, local, jobs.length > 0)
  storageKey(uid)
  await reconcilePhotos(storage, uid, next, jobs).catch(() => {})
  if (next.cloudVersion === local.cloudVersion) return local
  return cache(uid, next)
}

// Únicamente se consulta Firestore si la cola local tiene tareas vencidas.
export async function retryPhotoCleanup(uid) {
  if (!syncEnabled || !uid) return
  const jobs = await pendingCleanups(storage, uid)
  if (!jobs.length) return
  storageKey(uid)
  const latest = await pullCollection(db, uid, { rooms: [], devices: [] }, true)
  storageKey(uid)
  return reconcilePhotos(storage, uid, latest, jobs)
}

export async function saveCollection(uid, data, previous) {
  if (!syncEnabled) return { saved: await cache(uid, data), cleanupFailed: false }
  const cached = await cachedCollection(uid)
  if ((cached?.revision ?? 0) !== previous.revision) throw conflict()
  const { saved: next, cleanupFailed } = await saveWithPhotos(storage, uid, previous, data, pending => {
    storageKey(uid)
    return pushCollection(db, uid, previous, pending)
  })
  try {
    const saved = await cache(uid, next)
    return { saved, cleanupFailed }
  } catch (error) {
    if (next.cloudVersion !== previous.cloudVersion) {
      throw new Error('Firestore guardó los datos, pero falló la copia local. Actualiza la vista y comprueba las fotos.', { cause: 'cache' })
    }
    throw error
  }
}

// El registro anterior a la sincronización sólo se lee, nunca se mueve ni se elimina.
export async function originalCollection(uid) {
  storageKey(uid)
  return mapPhotos(await (await database).get('collections', uid), decodePhoto)
}

export async function verifyCollection(uid, saved) {
  const cached = await cachedCollection(uid)
  if (!cached || cached.revision !== saved.revision || !sameCollection(saved, cached)) throw conflict()
  if (!syncEnabled) return cached
  const remote = await pullCollection(db, uid, { rooms: [], devices: [] }, true)
  if (remote.cloudVersion !== saved.cloudVersion || !sameCollection(saved, remote)) throw conflict()
  return remote
}
