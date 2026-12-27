import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizePreferences, presentCatalog } from '../src/services/preferences.js'

test('Las cuentas sin ajustes conservan el inicio, la lista compacta y el tema del dispositivo', () => {
  assert.deepEqual(normalizePreferences(undefined, 'dark'), {
    startPage: 'shelf', view: 'compact', sortBy: 'artist', pageSize: 10, showShared: true, theme: 'dark',
  })
  assert.deepEqual(normalizePreferences({ startPage: 'lp-new', sortBy: 'constructor', view: '', pageSize: 0, showShared: 'false' }), normalizePreferences())
})

test('Orden natural de números y ubicaciones, con valores ausentes al final y sin modificar los originales', () => {
  const records = [
    { id: 'a', locationCode: 'A-10', number: '02', year: '1991' },
    { id: 'b', locationCode: 'A-2', number: '10', year: 1978, isShared: true },
    { id: 'c', locationCode: '', number: 0 },
  ]
  const order = sortBy => presentCatalog(records, { sortBy, showShared: true }).map(r => r.id)
  assert.deepEqual(order('locationCode'), ['b', 'a', 'c'])
  assert.deepEqual(order('year'), ['b', 'a', 'c'])
  assert.deepEqual(order('number'), ['c', 'a', 'b'])
  assert.deepEqual(presentCatalog(records, { sortBy: 'year', showShared: false }).map(r => r.id), ['a', 'c'])
  assert.deepEqual(records.map(r => r.id), ['a', 'b', 'c'])
})

test('La estantería y el listado usan el mismo orden de álbum y artista', () => {
  const records = [{ artist: 'Ana', album: 'Zafiro' }, { artist: 'Bea', album: 'Ámbar' }]
  for (const sortBy of ['artist', 'album']) {
    const settings = { sortBy, showShared: true }
    const mapped = records.map(raw => ({ raw, title: raw.album }))
    assert.deepEqual(presentCatalog(mapped, settings).map(r => r.raw), presentCatalog(records, settings))
  }
})
