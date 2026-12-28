import test from 'node:test'
import assert from 'node:assert/strict'
import { catalogText, searchFieldText, searchPredicate } from '../src/services/catalogSearch.js'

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

test('Busca sólo en el campo seleccionado, incluso con números y tildes', () => {
  const terms = {
    artist: 'rodriguez', album: 'unicornio', locationCode: 'b-012', number: '008',
    title: 'urgente cancion', composer: 'MARTINEZ', label: 'areito', year: '1982', catalogNumber: '4015',
  }
  const record = { ...lp, number: '008' }
  for (const [field, term] of Object.entries(terms)) {
    const match = searchPredicate(term)
    assert.ok(match(searchFieldText(record, 'lps')), field)
    for (const other of Object.keys(terms)) {
      assert.equal(match(searchFieldText(record, other)), field === other, field + ' / ' + other)
    }
  }
})

test('La búsqueda por canción o compositor no mezcla pistas ni incluye notas', () => {
  const record = { tracks: [...lp.tracks, { title: 'Azul', composer: 'Pérez' }] }
  assert.equal(searchPredicate('urgente azul')(searchFieldText(record, 'title')), false)
  assert.equal(searchPredicate('perez martinez')(searchFieldText(record, 'composer')), false)
  assert.equal(searchPredicate('en vivo')(searchFieldText(record, 'title')), false)
  assert.ok(searchPredicate('')(searchFieldText({}, 'title')))
  assert.equal(searchPredicate('azul')(searchFieldText({}, 'title')), false)
})
