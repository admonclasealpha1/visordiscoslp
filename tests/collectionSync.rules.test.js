import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initializeApp, deleteApp } from 'firebase/app'
import { connectFirestoreEmulator, getFirestore, doc, getDocFromServer, terminate } from 'firebase/firestore'
import { pullCollection, pushCollection } from '../src/services/collectionSync.js'

const host = process.env.FIRESTORE_EMULATOR_HOST
test('Sincronización de la colección física entre dos dispositivos', { skip: !host }, async t => {
  assert.match(host, /^127\.0\.0\.1:\d+$/)
  const uid = crypto.randomUUID()
  function connect(user) {
    const app = initializeApp({ projectId: 'demo-discolp' }, crypto.randomUUID())
    const db = getFirestore(app)
    connectFirestoreEmulator(db, '127.0.0.1', Number(host.split(':')[1]), { mockUserToken: { sub: user } })
    t.after(async () => { await terminate(db); await deleteApp(app) })
    return db
  }
  const first = connect(uid), second = connect(uid), stranger = connect('other')
  const root = 'users/' + uid + '/physicalCollection/main'
  const read = async path => (await getDocFromServer(doc(first, root + path))).data()
  const empty = { revision: 0, rooms: [], devices: [] }
  const image = new Blob(['local'])
  assert.equal(await pullCollection(first, uid, empty), empty)
  const a = await pushCollection(first, uid, empty, {
    ...empty, history: 'Mis discos', year: 1990, photo: image, position: 42,
    rooms: [{ id: 'r1', name: 'Sala', photos: [image] }, { id: 'r2', name: 'Estudio' }],
    devices: [{ id: 'd1', brand: 'A', type: 'CD', roomId: 'r1', photo: image, primary: true }],
  })
  assert.deepEqual(Object.keys(await read('')).sort(), ['coverKey', 'devices', 'history', 'position', 'rooms', 'version', 'year'])
  assert.deepEqual(await read('/rooms/r1'), { name: 'Sala', photoKeys: [] })
  assert.deepEqual(await read('/devices/d1'), { photoKey: null, brand: 'A', type: 'CD', roomId: 'r1', primary: true })
  const b = await pullCollection(second, uid, empty)
  assert.equal(b.year, 1990)
  assert.equal(b.history, 'Mis discos')
  assert.deepEqual(b.rooms.map(r => r.name), ['Sala', 'Estudio'])
  assert.equal(b.photo, null)
  assert.equal(b.devices[0].photo, null)
  assert.deepEqual(b.rooms[0].photos, [])
  assert.equal(await pullCollection(second, uid, b), b)
  await assert.rejects(pullCollection(stranger, uid, empty), { code: 'permission-denied' })

  const b2 = await pushCollection(second, uid, b, {
    ...b, devices: [{ ...b.devices[0], roomId: 'r2', brand: 'B' }],
    rooms: [{ id: 'r1', name: 'Sala grande' }, b.rooms[1]],
  })
  await assert.rejects(pushCollection(first, uid, a, { ...a, history: 'Edición antigua' }), { cause: 'conflict' })
  const a2 = await pullCollection(first, uid, a)
  assert.equal(a2.photo, image)
  assert.equal(a2.rooms[0].photos[0], image)
  assert.equal(a2.rooms[0].name, 'Sala grande')
  assert.equal(a2.devices[0].photo, image)
  assert.equal(a2.devices[0].roomId, 'r2')
  assert.equal(a2.rooms[1], a.rooms[1])
  const localOnly = await pushCollection(first, uid, a2, { ...a2, photo: null, position: 42 })
  assert.equal(localOnly.cloudVersion, a2.cloudVersion)
  assert.equal((await read('')).version, b2.cloudVersion)
  await pushCollection(second, uid, b2, { ...b2, devices: [], rooms: [b2.rooms[0]], history: '', year: '' })
  const a3 = await pullCollection(first, uid, localOnly)
  assert.equal(a3.history, '')
  assert.equal(a3.year, '')
  assert.equal(a3.devices.length, 0)
  assert.equal(a3.rooms.length, 1)
  assert.equal(await read('/devices/d1'), undefined)
  assert.equal(await read('/rooms/r2'), undefined)
})

test('Portada, galerías y equipos sincronizan referencias y encuadre sin archivos', { skip: !host }, async t => {
  assert.match(host, /^127\.0\.0\.1:\d+$/)
  const uid = crypto.randomUUID()
  const app = initializeApp({ projectId: 'demo-discolp' }, uid)
  const db = getFirestore(app)
  connectFirestoreEmulator(db, '127.0.0.1', Number(host.split(':')[1]), { mockUserToken: { sub: uid } })
  t.after(async () => { await terminate(db); await deleteApp(app) })
  const empty = { rooms: [], devices: [] }
  const photo = 'cover/' + crypto.randomUUID()
  const photos = ['rooms/' + crypto.randomUUID(), 'rooms/' + crypto.randomUUID()]
  const equipment = 'devices/' + crypto.randomUUID()
  const initial = await pushCollection(db, uid, empty, {
    photo, position: 71, rooms: [{ id: 'r', name: 'Sala', photos }],
    devices: [{ id: 'd', roomId: 'r', photo: equipment }],
  })
  const second = await pullCollection(db, uid, empty)
  assert.equal(second.photo, photo)
  assert.equal(second.position, 71)
  assert.deepEqual(second.rooms[0].photos, photos)
  assert.equal(second.devices[0].photo, equipment)
  const next = await pushCollection(db, uid, second, {
    ...second, photo: null, rooms: [{ ...second.rooms[0], photos: [photos[1]] }],
    devices: [{ ...second.devices[0], photo: null }],
  })
  assert.notEqual(next.cloudVersion, initial.cloudVersion)
  const updated = await pullCollection(db, uid, initial)
  assert.equal(updated.photo, null)
  assert.deepEqual(updated.rooms[0].photos, [photos[1]])
  assert.equal(updated.devices[0].photo, null)
})
