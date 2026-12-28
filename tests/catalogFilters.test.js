import test from 'node:test'
import assert from 'node:assert/strict'
import { catalogFilters, catalogFilterPredicate, filterOptions } from '../src/services/catalogFilters.js'

const records = [
  { artist: 'Silvio Rodríguez', genre: 'Trova', subgenre: 'Nueva trova', year: 1978,
    country: 'Cuba', format: 'LP', label: 'Areito', locationColor: '#123abc' },
  { artist: 'SILVIO RODRIGUEZ', genre: 'Trova', year: '1982', country: 'Cuba', isShared: true },
  { artist: 'Silvio Rodríguez y otros', year: '', country: 'Colombia' },
  {},
]
const match = values => records.filter(catalogFilterPredicate(catalogFilters(values)))

test('Combina campos completos y normaliza tildes, mayúsculas y espacios', () => {
  assert.equal(filterOptions(records, 'artist').length, 2)
  assert.deepEqual(match({ artist: 'silvio  rodriguez' }), records.slice(0, 2))
  assert.deepEqual(match({ artist: 'silvio rodriguez', label: 'areito', genre: 'trova',
    subgenre: 'Nueva trova', format: 'LP', country: 'Cuba', locationColor: '#123ABC' }), [records[0]])
  assert.deepEqual(match({ country: 'Colombia', genre: 'Trova' }), [])
  assert.deepEqual(match({ locationColor: '#222222' }), [])
  assert.deepEqual(match({}), records)
})

test('Los extremos del intervalo se incluyen y se puede limitar a un solo año', () => {
  assert.deepEqual(match({ from: '1978', to: '1982' }), records.slice(0, 2))
  assert.deepEqual(match({ from: '1982', to: '1982' }), [records[1]])
  assert.deepEqual(match({ to: '1978' }), [records[0]])
  assert.deepEqual(match({ from: '1983' }), [])
})

test('Distingue propios y compartidos y descarta valores de sesión no válidos', () => {
  assert.deepEqual(match({ ownership: 'shared', year: '', country: 'Cuba' }), [records[1]])
  assert.deepEqual(match({ ownership: 'owned', genre: 'Trova' }), [records[0]])
  assert.deepEqual(match({ ownership: 'unknown', locationColor: 'red', from: 'x' }), records)
})
