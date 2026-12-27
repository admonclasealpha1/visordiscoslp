import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createBackup, readBackup, planImport } from '../src/services/collectionBackup.js'
import { sameCollection } from '../src/services/collectionSync.js'

const password = 'prueba-privada-2026'
const account = JSON.stringify(['demo-discolp', 'alice'])
const empty = { rooms: [], devices: [] }
const photo = new Blob([Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA','base64')], { type: 'image/webp' })
const source = {
  year: 1982, history: 'Recuerdos de la casa', position: 36, photo,
  rooms: [{ id: 'room', name: 'Sala', photos: [photo, photo] }],
  devices: [{ id: 'player', roomId: 'room', model: 'SL-1200', primary: true, notes: 'Azul', photo }],
}

test('Respaldo cifrado y restauración sin recomprimir las imágenes', async () => {
  const archive = await createBackup(source, account, password)
  assert.ok(!Buffer.from(await archive.arrayBuffer()).includes(source.history))
  const saved = await readBackup(archive, account, password)
  assert.equal(saved.history, source.history)
  assert.equal(saved.position, 36)
  assert.equal(saved.devices[0].notes, 'Azul')
  assert.deepEqual(await saved.devices[0].photo.arrayBuffer(), await photo.arrayBuffer())
  assert.equal(saved.rooms[0].photos[0], saved.photo)
  assert.equal(saved.rooms[0].photos.length, 2)
  await assert.rejects(readBackup(archive, 'bob', password), /otra cuenta/)
  await assert.rejects(readBackup(archive, account, password + 'x'), /incorrecta/)
  await assert.rejects(readBackup(archive.slice(0, -5), account, password), /dañado/)
})

test('Repetir la importación conserva la colección y descarta fotos duplicadas por contenido', async () => {
  const first = await planImport(empty, source)
  assert.deepEqual(first.counts, { rooms: 1, devices: 1, photos: 3, fields: 2 })
  const second = await planImport(first.next, source)
  assert.equal(second.changed, false)
  assert.equal(empty.rooms.length, 0)
  assert.equal(source.rooms[0].photos.length, 2)
  assert.equal(second.next.rooms[0].photos.length, 1)
})

test('La importación respeta los datos actuales y señala equipos ambiguos', async () => {
  const current = {
    history: 'Mi historia actual',
    rooms: [{ id: 'other', name: ' SALA ', photos: ['rooms/abc'] }],
    devices: [{ id: 'existing', roomId: 'other', model: 'sl-1200' }],
  }
  const plan = await planImport(current, source, async () => photo)
  assert.equal(plan.next.history, current.history)
  assert.equal(plan.next.year, 1982)
  assert.equal(plan.next.rooms.length, 1)
  assert.deepEqual(plan.next.rooms[0].photos, ['rooms/abc'])
  assert.deepEqual(plan.next.devices, current.devices)
  assert.ok(plan.conflicts.includes('Historia'))
  assert.ok(plan.conflicts.some(conflict => conflict.includes('repetido')))
})

test('La verificación detecta cambios de forma independiente a la revisión', () => {
  assert.ok(sameCollection(source, { ...source, revision: 9 }))
  assert.ok(!sameCollection(source, { ...source, year: 1983 }))
  assert.ok(!sameCollection(source, { ...source, devices: [] }))
  assert.ok(!sameCollection(source, { ...source, rooms: [{ ...source.rooms[0], photos: ['rooms/otra'] }] }))
})
