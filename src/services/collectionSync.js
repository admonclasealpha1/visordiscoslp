import { doc, runTransaction } from 'firebase/firestore'

// Sólo se sincronizan campos conocidos y referencias relativas, nunca blobs ni enlaces.
const fields = {
  rooms: ['name'],
  devices: ['roomId', 'type', 'brand', 'model', 'year', 'acquired', 'condition', 'primary', 'specs', 'notes'],
}
const sections = Object.keys(fields)
function pick(item, keys) {
  const result = {}
  for (const key of keys) {
    if (['string', 'number', 'boolean'].includes(typeof item[key])) result[key] = item[key]
  }
  return result
}
const photoKey = value => typeof value === 'string' ? value : null
const header = data => ({
  history: data.history || '', year: data.year || '',
  coverKey: photoKey(data.photo), position: data.position ?? 50,
})
function serialize(item, section) {
  const values = pick(item, fields[section])
  if (section === 'rooms') values.photoKeys = (item.photos || []).filter(photoKey)
  else values.photoKey = photoKey(item.photo)
  return values
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const byId = items => new Map(items.map(item => [item.id, item]))

export function sameCollection(a, b) {
  return same(header(a), header(b)) && sections.every(section =>
    a[section].length === b[section].length && a[section].every((item, index) => {
      const actual = b[section][index]
      return actual.id === item.id && same(serialize(item, section), serialize(actual, section))
    }))
}

function mainRef(db, uid) {
  if (!uid) throw new Error('Sesión inválida')
  return doc(db, 'users', uid, 'physicalCollection', 'main')
}

export function conflict() {
  return new Error('La colección cambió en otro dispositivo o pestaña. Copia los cambios que quieras conservar y actualiza la vista.', { cause: 'conflict' })
}

// El documento principal contiene el orden y la versión de cada elemento.
// Si la caché está vigente sólo se lee ese documento, sin suscripciones.
export async function pullCollection(db, uid, local, verifyAll = false) {
  const main = mainRef(db, uid)
  return runTransaction(db, async tx => {
    const meta = (await tx.get(main)).data()
    if (!meta) {
      if (local.cloudVersion) throw conflict()
      return local
    }
    if (!meta?.version) throw new Error('Ficha incompleta')
    if (!verifyAll && meta.version === local.cloudVersion) return local
    const next = { ...local, history: meta.history || '', year: meta.year || '', cloudVersion: meta.version }
    if (Object.hasOwn(meta, 'coverKey')) {
      next.photo = meta.coverKey ?? (local.photo instanceof Blob ? local.photo : null)
      next.position = meta.position ?? 50
    }
    for (const section of sections) {
      const cached = byId(local[section])
      next[section] = await Promise.all(meta[section].map(async ({ id, version }) => {
        const prior = cached.get(id)
        if (!verifyAll && prior && prior.cloudVersion === version) return prior
        const snapshot = await tx.get(doc(main, section, id))
        if (!snapshot.exists() || !version) throw new Error('Ficha incompleta')
        const item = { id, cloudVersion: version, ...pick(snapshot.data(), fields[section]) }
        const remote = snapshot.data()
        if (section === 'rooms') {
          const localPhotos = (prior?.photos || []).filter(photo => photo instanceof Blob)
          item.photos = [...(remote.photoKeys || []), ...localPhotos]
        } else item.photo = remote.photoKey ?? (prior?.photo instanceof Blob ? prior.photo : null)
        return item
      }))
    }
    return next
  })
}

export async function pushCollection(db, uid, previous, next) {
  const main = mainRef(db, uid)
  const version = crypto.randomUUID()
  const result = { ...next, cloudVersion: version }
  const meta = { ...header(next), version }
  const changes = []
  for (const section of sections) {
    const pending = byId(previous[section])
    result[section] = next[section].map(item => {
      const prior = pending.get(item.id)
      pending.delete(item.id)
      const values = serialize(item, section)
      if (prior && same(serialize(prior, section), values)) {
        return { ...item, cloudVersion: prior.cloudVersion }
      }
      changes.push({ ref: doc(main, section, item.id), values })
      return { ...item, cloudVersion: version }
    })
    for (const id of pending.keys()) changes.push({ ref: doc(main, section, id) })
    meta[section] = result[section].map(item => ({ id: item.id, version: item.cloudVersion }))
  }
  // Un borrador sin cambios remotos no necesita otra transacción.
  if (!changes.length && same(header(previous), header(next))) {
    return { ...result, cloudVersion: previous.cloudVersion }
  }
  await runTransaction(db, async tx => {
    const current = (await tx.get(main)).data()
    if (current?.version !== previous.cloudVersion) throw conflict()
    for (const { ref, values } of changes) {
      if (values) tx.set(ref, values, { merge: true })
      else tx.delete(ref)
    }
    tx.set(main, meta, { merge: true })
  })
  return result
}
