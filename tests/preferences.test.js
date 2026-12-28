import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizePreferences, presentCatalog, sortResults } from '../src/services/preferences.js'

test('El código físico ordena números y volúmenes sin mover los vacíos al principio', () => {
  const records = ['10', '2', '', '14/10', '14/2'].map(id => ({
    id, locationCode: id ? 'SO-S,JM ' + id : '  ',
  }))
  const ids = descending => sortResults(records, 'locationCode', descending).map(lp => lp.id)
  assert.deepEqual(ids(false), ['2', '10', '14/2', '14/10', ''])
  assert.deepEqual(ids(true), ['14/10', '14/2', '10', '2', ''])
  assert.deepEqual(records.map(lp => lp.id), ['10', '2', '', '14/10', '14/2'])
})

test('El desempate de un código compartido usa artista, año y álbum', () => {
  const records = [
    { artist: 'Bea', year: '1960', album: 'B' },
    { artist: 'Álex', year: '1980', album: 'C' },
    { artist: 'Álex', year: '1978', album: 'Z' },
    { artist: 'Álex', year: '1980', album: 'A' },
  ].map(lp => ({ ...lp, locationCode: 'SIL-001' }))
  assert.deepEqual(sortResults(records, 'locationCode').map(lp => lp.album), ['Z', 'A', 'C', 'B'])
})

test('Ordena fechas de registro de Firebase y texto, dejando al final las ausentes', () => {
  const records = [{ id: 1 }, { id: 2, createdAt: { toMillis: () => 1000 } },
    { id: 3, createdAt: '2020-01-01' }]
  assert.deepEqual(sortResults(records, 'createdAt', true).map(lp => lp.id), [3, 2, 1])
  assert.deepEqual(sortResults(records, 'createdAt').map(lp => lp.id), [2, 3, 1])
})

test('Las cuentas sin ajustes conservan el inicio, la lista compacta y el tema del dispositivo', () => {
  assert.deepEqual(normalizePreferences(undefined, 'dark'), {
    startPage: 'shelf', view: 'compact', sortBy: 'locationCode', pageSize: 10, showShared: true, theme: 'dark',
    searchField: 'lps', descending: false, rememberSearch: true, semanticOrder: 'relevance', semanticLimit: 5,
  })
  assert.deepEqual(normalizePreferences({ startPage: 'lp-new', sortBy: 'constructor', view: '', pageSize: 0, showShared: 'false' }), normalizePreferences())
})

test('Conserva los criterios guardados y valida las nuevas preferencias', () => {
  assert.equal(normalizePreferences({ sortBy: 'artist' }).sortBy, 'artist')
  const values = { sortBy: 'createdAt', descending: true, searchField: 'composer',
    rememberSearch: false, semanticOrder: 'catalog', semanticLimit: 10 }
  assert.deepEqual(normalizePreferences(values), { ...normalizePreferences(), ...values })
  assert.deepEqual(normalizePreferences({ semanticLimit: 500, searchField: 'constructor',
    semanticOrder: 'other', descending: 'false' }), normalizePreferences())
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
