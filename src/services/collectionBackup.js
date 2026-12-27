// Contenedor binario versionado: cabecera, sal, IV y contenido autenticado.
// Las fotos WebP se guardan una sola vez y se restauran sin recomprimir.
const encoder = new TextEncoder()
const magic = encoder.encode('DiscoLP1')
const deviceFields = ['id', 'roomId', 'type', 'brand', 'model', 'year', 'acquired', 'condition', 'primary', 'specs', 'notes']
const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id)
const check = ok => {
  if (!ok) throw new Error('El respaldo está incompleto o tiene un formato incompatible.')
}
const scalarFields = (item, fields) => Object.fromEntries(fields
  .filter(key => ['number', 'string', 'boolean'].includes(typeof item[key]))
  .map(key => [key, item[key]]))

async function derive(password, salt) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

async function digest(blob) {
  const bytes = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')
}

async function webp(blob) {
  check(blob instanceof Blob && blob.size > 12 && blob.size <= 5 * 1024 * 1024)
  const head = await blob.slice(0, 12).text()
  check(head.startsWith('RIFF') && head.endsWith('WEBP'))
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob)
    bitmap.close()
  }
}

export async function createBackup(data, account, password, resolve) {
  const files = new Map()
  async function add(photo) {
    if (!photo) return null
    const blob = photo instanceof Blob ? photo : await resolve(photo)
    await webp(blob)
    const hash = await digest(blob)
    files.set(hash, blob)
    return hash
  }
  const rooms = [], devices = []
  for (const room of data.rooms) {
    const photos = []
    for (const photo of room.photos || []) photos.push(await add(photo))
    rooms.push({ id: room.id, name: room.name, photos })
  }
  for (const item of data.devices) {
    devices.push({ ...scalarFields(item, deviceFields), photo: await add(item.photo) })
  }
  const manifest = {
    account, created: new Date().toISOString(), history: data.history || '', year: data.year || '',
    position: data.position ?? 50, photo: await add(data.photo), rooms, devices,
    files: [...files].map(([key, blob]) => [key, blob.size]),
  }
  const json = encoder.encode(JSON.stringify(manifest))
  const prefix = new DataView(new ArrayBuffer(4))
  prefix.setUint32(0, json.length)
  const plain = await new Blob([prefix, json, ...files.values()]).arrayBuffer()
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await derive(password, salt), plain)
  return new Blob([magic, salt, iv, encrypted], { type: 'application/octet-stream' })
}

export async function readBackup(file, account, password) {
  const head = new Uint8Array(await file.slice(0, 36).arrayBuffer())
  check(head.length === 36 && magic.every((n, i) => head[i] === n))
  let plain
  try {
    const key = await derive(password, head.slice(8, 24))
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: head.slice(24) }, key, await file.slice(36).arrayBuffer())
  } catch {
    throw new Error('Contraseña incorrecta o archivo dañado.')
  }
  const length = new DataView(plain).getUint32(0)
  check(length + 4 <= plain.byteLength)
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(plain, 4, length)))
  if (meta.account !== account) throw new Error('Este respaldo pertenece a otra cuenta o entorno.')
  check(Array.isArray(meta.rooms) && Array.isArray(meta.devices) && Array.isArray(meta.files))
  check(typeof meta.history === 'string' && (meta.year === '' || Number.isInteger(meta.year)))
  check(Number.isFinite(meta.position) && meta.position >= 0 && meta.position <= 100)
  const files = new Map()
  let start = 4 + length
  for (const [hash, size] of meta.files) {
    check(Number.isSafeInteger(size) && size > 0 && start + size <= plain.byteLength)
    const blob = new Blob([new Uint8Array(plain, start, size)], { type: 'image/webp' })
    await webp(blob)
    check(await digest(blob) === hash)
    files.set(hash, blob)
    start += size
  }
  check(start === plain.byteLength)
  function photo(key) {
    if (key === null) return null
    check(files.has(key))
    return files.get(key)
  }
  const roomIds = new Set(), deviceIds = new Set()
  const rooms = meta.rooms.map(room => {
    check(validId(room.id) && !roomIds.has(room.id) && typeof room.name === 'string' && room.name.trim())
    roomIds.add(room.id)
    return { id: room.id, name: room.name, photos: room.photos.map(photo) }
  })
  const devices = meta.devices.map(item => {
    check(validId(item.id) && !deviceIds.has(item.id) && roomIds.has(item.roomId))
    deviceIds.add(item.id)
    return { ...scalarFields(item, deviceFields), photo: photo(item.photo) }
  })
  return { history: meta.history, year: meta.year, position: meta.position, photo: photo(meta.photo), rooms, devices }
}

const normalize = value => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
const identity = device => [device.type, device.brand, device.model].map(normalize).join('|')
const empty = v => v === undefined || v === null || v === ''

// Plan aditivo: conserva las referencias remotas y nunca borra ni sustituye un valor existente.
export async function planImport(current, source, resolve, promoteLocal = false) {
  const next = { ...current, rooms: current.rooms.map(r => ({ ...r, photos: [...(r.photos || [])] })),
    devices: current.devices.map(d => ({ ...d })) }
  const counts = { rooms: 0, devices: 0, photos: 0, fields: 0 }
  const conflicts = []
  const hashes = new Map()
  async function hash(value) {
    if (!hashes.has(value)) hashes.set(value, await digest(value instanceof Blob ? value : await resolve(value)))
    return hashes.get(value)
  }
  function fill(target, item, key, label) {
    if (empty(item[key])) return
    if (empty(target[key])) {
      target[key] = item[key]
      counts.fields++
    } else if (target[key] !== item[key]) conflicts.push(label)
  }
  async function single(target, item, label) {
    if (!item.photo) return
    if (target.photo && await hash(target.photo) !== await hash(item.photo)) {
      conflicts.push(label)
      return
    }
    if (!target.photo || (promoteLocal && target.photo instanceof Blob)) {
      target.photo = item.photo
      counts.photos++
    }
  }
  fill(next, source, 'history', 'Historia')
  fill(next, source, 'year', 'Año de inicio')
  if (!next.photo && source.photo) next.position = source.position
  await single(next, source, 'Portada')
  const roomIds = new Map()
  for (const item of source.rooms) {
    let room = next.rooms.find(r => r.id === item.id) || next.rooms.find(r => normalize(r.name) === normalize(item.name))
    if (!room) {
      room = { id: item.id, name: item.name, photos: [] }
      next.rooms.push(room)
      counts.rooms++
    } else if (normalize(room.name) !== normalize(item.name)) {
      conflicts.push('Espacio · ' + item.name)
    }
    roomIds.set(item.id, room.id)
    if (!item.photos.length) continue
    const originals = new Set(room.photos.filter(value => value instanceof Blob))
    const seen = new Map()
    for (const [i, value] of room.photos.entries()) seen.set(await hash(value), i)
    for (const photo of item.photos) {
      const key = await hash(photo)
      if (!seen.has(key)) {
        seen.set(key, room.photos.length)
        room.photos.push(photo)
        counts.photos++
      } else if (promoteLocal && originals.has(room.photos[seen.get(key)])) {
        room.photos[seen.get(key)] = photo
        counts.photos++
      }
    }
  }
  for (const item of source.devices) {
    const roomId = roomIds.get(item.roomId)
    const label = [item.brand, item.model].filter(Boolean).join(' ')
    let target = next.devices.find(d => d.id === item.id)
    if (!target) {
      if (next.devices.some(d => d.roomId === roomId && identity(d) === identity(item))) {
        conflicts.push('Posible equipo repetido · ' + label)
        continue
      }
      target = { ...item, roomId, photo: null }
      next.devices.push(target)
      counts.devices++
    } else {
      if (['type', 'brand', 'model'].some(key => !empty(target[key]) && !empty(item[key]) && normalize(target[key]) !== normalize(item[key]))) {
        conflicts.push('Identidad del equipo · ' + label)
        continue
      }
      if (target.roomId !== roomId) conflicts.push('Ubicación · ' + label)
      for (const key of deviceFields.slice(2)) fill(target, item, key, 'Datos de ' + label)
    }
    await single(target, item, 'Foto de ' + label)
  }
  return { next, counts, conflicts: [...new Set(conflicts)], changed: Object.values(counts).some(Boolean) }
}
