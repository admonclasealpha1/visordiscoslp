import test from 'node:test'
import assert from 'node:assert/strict'
import { catalogText, searchPredicate } from '../src/services/catalogSearch.js'

const lp = {
  artist: 'Silvio Rodríguez', album: 'Unicornio', year: 1982, label: 'Areito',
  locationCode: 'B-012', catalogNumber: 'LD 4015', genre: 'Trova', isShared: true,
  tracks: [null, { title: 'Canción urgente', composer: 'Martínez', trackNotes: 'En vivo' }],
  extraImages: [{ name: 'Inserto' }], notes: 'Edición especial', barcode: '00123',
}

test('Combina campos en cualquier orden, sin distinguir tildes ni mayúsculas', () => {
  const text = catalogText(lp)
  for (const q of [' 1982   RODRIGUEZ ', 'trova unicornio', 'martinez canción', 'b-012 areito', 'LD 4015 inserto', '00123 especial', 'en vivo']) {
    assert.ok(searchPredicate(q)(text), q)
  }
  assert.equal(searchPredicate('1982 CBS')(text), false)
})

test('Usa el nombre actual de la colección y admite fichas incompletas', () => {
  assert.ok(searchPredicate('musica')(catalogText({}, 'Música')))
  assert.ok(searchPredicate(' ')(catalogText({})))
  assert.equal(searchPredicate('undefined')(catalogText({})), false)
  assert.ok(searchPredicate('0')(catalogText({ number: 0 })))
})
