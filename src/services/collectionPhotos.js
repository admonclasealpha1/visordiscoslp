import { cacheGeneration, cachedPhoto, photoDatabase, photoScope, prunePhotos, rememberPhoto } from './photoCache.js'
import { deleteObject, getBlob, getMetadata, ref, uploadBytes } from 'firebase/storage'

const limits = { cover: 2400, rooms: 1920, devices: 1200, thumb: 400 }
const targets = { cover: 600, rooms: 400, devices: 200, thumb: 40 }
const metadata = { contentType: 'image/webp', cacheControl: 'private, no-store' }

let nativeWebp
export async function compressPhoto(file, kind) {
  if (!limits[kind] || !file.type.startsWith('image/') || file.size > 20 * 1024 * 1024) throw new Error('Imagen inválida')
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, limits[kind] / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    let pixels
    for (const quality of [.85, .76, .66, .56]) {
      let blob
      if (nativeWebp !== false) {
        blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', quality))
        nativeWebp = blob?.type === 'image/webp'
      }
      if (!nativeWebp) {
        const { encodeWebp } = await import('./webpFallback')
        pixels ??= context.getImageData(0, 0, canvas.width, canvas.height)
        blob = await encodeWebp(pixels, quality)
      }
      if (!blob?.size || blob.type !== 'image/webp') throw new Error('No se pudo generar la imagen WebP')
      if (blob.size <= targets[kind] * 1024 || quality === .56) {
        if (blob.size > (kind === 'thumb' ? 256 : 5120) * 1024) throw new Error('Imagen demasiado grande')
        return blob
      }
    }
  } finally {
    bitmap.close()
  }
}

export function photoPath(uid, key, thumb = false) {
  if (!uid || !/^(cover|rooms|devices)\/[a-f0-9-]{36}$/.test(key)) throw new Error('Referencia de foto inválida')
  return `users/${uid}/physicalCollection/${key}/${thumb ? 'thumb' : 'photo'}.webp`
}

export function downloadPhoto(storage, uid, key, thumb) {
  const file = ref(storage, photoPath(uid, key, thumb))
  return cachedPhoto(photoScope(storage, uid), key, thumb, () =>
    getBlob(file, thumb ? 256 * 1024 : 5 * 1024 * 1024))
}

function keys(data) {
  return new Set([data.photo, ...data.rooms.flatMap(room => room.photos || []),
    ...data.devices.map(device => device.photo)].filter(value => typeof value === 'string'))
}

// Sólo durante la migración: verificar los objetos nuevos sin volver a descargar las fotos.
export async function verifyImportedPhotos(storage, uid, before, saved) {
  const prior = keys(before)
  for (const key of keys(saved)) {
    if (prior.has(key)) continue
    for (const thumb of [false, true]) {
      const file = await getMetadata(ref(storage, photoPath(uid, key, thumb)))
      if (!file.size || file.contentType !== 'image/webp') throw new Error('Foto incompleta')
    }
  }
}

// El registro local se escribe antes de subir o sustituir archivos. Sólo contiene
// claves aleatorias de esta colección, nunca URLs, imágenes ni rutas de discos.
const grace = 24 * 60 * 60 * 1000
const pairs = keys => keys.flatMap(key => [{ key, thumb: true }, { key, thumb: false }])

export function obsoleteFiles(files, data) {
  const retained = keys(data)
  return files.filter(file => !retained.has(file.key))
}

async function journal(job, files, delay = grace) {
  const db = await photoDatabase()
  if (!files.length) return db.delete('pending', job.id)
  await db.put('pending', { ...job, files, after: Date.now() + delay })
}

async function removeFiles(storage, uid, job, files) {
  const failed = []
  for (const file of files) {
    try {
      await deleteObject(ref(storage, photoPath(uid, file.key, file.thumb)))
    } catch (error) {
      if (error.code !== 'storage/object-not-found') failed.push(file)
    }
  }
  await journal(job, failed, 0)
  return failed.length
}

export async function pendingCleanups(storage, uid) {
  const jobs = await (await photoDatabase()).getAllFromIndex('pending', 'scope', photoScope(storage, uid))
  return jobs.filter(job => job.after <= Date.now())
}

export async function reconcilePhotos(storage, uid, data, jobs = []) {
  const scope = photoScope(storage, uid)
  await prunePhotos(scope, keys(data)).catch(() => {})
  let remaining = 0
  for (const job of jobs) {
    if (job.scope === scope) remaining += await removeFiles(storage, uid, job, obsoleteFiles(job.files, data))
  }
  return remaining
}

// Las versiones son inmutables. El documento sólo cambia cuando ambas cargas terminan.
export async function saveWithPhotos(storage, uid, previous, data, commit) {
  const created = []
  const original = keys(previous)
  const scope = photoScope(storage, uid)
  const epoch = cacheGeneration()
  const job = { id: crypto.randomUUID(), scope }
  let obsolete = []
  async function store(photo, kind) {
    if (!(photo instanceof Blob)) return photo
    const key = kind + '/' + crypto.randomUUID()
    const thumb = await compressPhoto(photo, 'thumb')
    created.push(key)
    await journal(job, pairs(created))
    await uploadBytes(ref(storage, photoPath(uid, key)), photo, metadata)
    await uploadBytes(ref(storage, photoPath(uid, key, true)), thumb, metadata)
    await Promise.all([
      rememberPhoto(scope, key, false, photo, epoch),
      rememberPhoto(scope, key, true, thumb, epoch),
    ])
    return key
  }

  let saved
  let committing = false
  try {
    const next = { ...data, rooms: [], devices: [] }
    // La migración de las imágenes locales anteriores se hará por separado.
    if (data.photo !== previous.photo) next.photo = await store(data.photo, 'cover')
    const rooms = new Map(previous.rooms.map(r => [r.id, r]))
    for (const room of data.rooms) {
      const existing = new Set(rooms.get(room.id)?.photos)
      const photos = []
      for (const photo of room.photos || []) {
        photos.push(existing.has(photo) ? photo : await store(photo, 'rooms'))
      }
      next.rooms.push({ ...room, photos })
    }
    const devices = new Map(previous.devices.map(d => [d.id, d]))
    for (const device of data.devices) {
      const prior = devices.get(device.id)
      next.devices.push(device.photo === prior?.photo ? device : { ...device, photo: await store(device.photo, 'devices') })
    }
    obsolete = obsoleteFiles(pairs([...original]), next)
    if (obsolete.length) await journal(job, [...pairs(created), ...obsolete])
    committing = true
    saved = await commit(next)
  } catch (error) {
    // Una respuesta de red ambigua puede corresponder a una transacción confirmada.
    if (!committing || error.cause === 'conflict' || error.code === 'permission-denied') {
      if (created.length || obsolete.length) {
        await removeFiles(storage, uid, job, pairs(created)).catch(() => {})
        await prunePhotos(scope, original).catch(() => {})
      }
    }
    throw error
  }
  let cleanupFailed = false
  if (created.length || obsolete.length) {
    try {
      cleanupFailed = (await removeFiles(storage, uid, job, obsolete)) > 0
      await prunePhotos(scope, keys(saved)).catch(() => {})
    } catch {
      // El registro previo sigue disponible para verificarlo en la próxima sincronización.
      cleanupFailed = true
    }
  }
  return { saved, cleanupFailed }
}
