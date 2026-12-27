import test from 'node:test'
import assert from 'node:assert/strict'
import { summarize, distribution } from '../src/services/collectionStats.js'
import { normalizePreferences, startPages } from '../src/services/preferences.js'

test('La preferencia anterior de Dashboard abre Mi colección', () => {
  assert.equal(normalizePreferences({ startPage: 'dashboard' }).startPage, 'my-collection')
  assert.equal(Object.hasOwn(startPages, 'dashboard'), false)
})

const records = [
  { artist: ' Ana ', label: 'ABC', country: 'Colombia', format: 'LP', year: '1979' },
  { artist: 'ana', label: 'abc', country: 'Colombia ', format: 'CD', year: 1980 },
  { year: 'Sin dato' },
]
test('Resumen sin duplicados ni valores vacíos', () => {
  assert.deepEqual(summarize(records), { Discos: 3, Artistas: 1, Sellos: 1, Formatos: 2, Países: 1 })
  assert.deepEqual(distribution(records, 'country'), [{ label: 'Colombia', count: 2 }, { label: 'Sin definir', count: 1 }])
})
test('Décadas ordenadas, con registros sin año al final', () => {
  assert.deepEqual(distribution(records, 'decade').map(g => g.label), ['1970', '1980', 'Sin definir'])
})
