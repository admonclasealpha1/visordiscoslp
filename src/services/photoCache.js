import { openDB } from 'idb'

// Índice separado para calcular el espacio utilizado sin cargar todas las imágenes.
const maxBytes = 40 * 1024 * 1024
const maxEntries = 300
const maxAge = 7 * 86400000
let connection
export function photoDatabase() {
  return connection ??= openDB('discolp-photo-cache', 1, {
    upgrade(db) {
      db.createObjectStore('files')
      db.createObjectStore('index', { keyPath: 'id' }).createIndex('scope', 'scope')
      db.createObjectStore('pending', { keyPath: 'id' }).createIndex('scope', 'scope')
    },
  })
}

export const photoScope = (storage, uid) => JSON.stringify([storage.app.options.projectId, uid])
const pending = new Map()
let generation = 0
export const cacheGeneration = () => generation

export function evictions(entries, now, active) {
  let bytes = 0
  let count = 0
  return entries.sort((a, b) => b.used - a.used).filter(entry => {
    if ((active && !active.has(entry.key)) || now - entry.created >= maxAge) return true
    bytes += entry.size
    return ++count > maxEntries || bytes > maxBytes
  })
}

function drop(tx, id) {
  tx.objectStore('index').delete(id)
  tx.objectStore('files').delete(id)
}

async function trim(tx, scope, active) {
  const entries = await tx.objectStore('index').index('scope').getAll(scope)
  for (const { id } of evictions(entries, Date.now(), active)) drop(tx, id)
}

export async function prunePhotos(scope, active) {
  const tx = (await photoDatabase()).transaction(['index', 'files'], 'readwrite')
  await trim(tx, scope, active)
  await tx.done
}

// Sólo se purgan archivos temporales. La cola no contiene fotos y debe sobrevivir al cierre.
export async function clearPhotoCache(scope) {
  generation++
  pending.clear()
  await prunePhotos(scope, new Set())
}

export function rememberPhoto(scope, key, thumb, blob, epoch = generation) {
  const id = JSON.stringify([scope, key, thumb])
  // WebKit en navegación privada admite ArrayBuffer, pero puede rechazar Blob.
  return Promise.all([photoDatabase(), blob.arrayBuffer()]).then(async ([db, bytes]) => {
    if (epoch !== generation) return
    const now = Date.now()
    const tx = db.transaction(['index', 'files'], 'readwrite')
    tx.objectStore('files').put(bytes, id)
    tx.objectStore('index').put({ id, scope, key, size: blob.size, used: now, created: now })
    await trim(tx, scope)
    await tx.done
  }).catch(() => {}) // Una cuota agotada no debe impedir leer ni guardar en Firebase.
}

async function lookup(id) {
  const tx = (await photoDatabase()).transaction(['index', 'files'], 'readwrite')
  const index = tx.objectStore('index')
  const entry = await index.get(id)
  if (!entry) return
  if (Date.now() - entry.created >= maxAge) {
    drop(tx, id)
    await tx.done
    return
  }
  const blob = await tx.objectStore('files').get(id)
  if (blob) await index.put({ ...entry, used: Date.now() })
  await tx.done
  return blob instanceof ArrayBuffer ? new Blob([blob], { type: 'image/webp' }) : blob
}

export function cachedPhoto(scope, key, thumb, download) {
  const id = JSON.stringify([scope, key, thumb])
  if (pending.has(id)) return pending.get(id)
  const epoch = generation
  const request = lookup(id).catch(() => null).then(async cached => {
    if (epoch !== generation) throw new Error('La sesión ha cambiado')
    if (cached) return cached
    const blob = await download()
    await rememberPhoto(scope, key, thumb, blob, epoch)
    return blob
  }).finally(() => {
    if (pending.get(id) === request) pending.delete(id)
  })
  pending.set(id, request)
  return request
}
