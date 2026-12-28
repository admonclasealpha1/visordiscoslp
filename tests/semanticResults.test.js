import test from 'node:test'
import assert from 'node:assert/strict'
import { completeResults, semanticRecord } from '../src/services/semanticResults.js'
import { sortResults } from '../src/services/preferences.js'

test('Completa desde el catálogo de la cuenta y consulta una sola vez cada ficha faltante', async () => {
  const reads = []
  const rows = [{ lpId: 'b', score: 1 }, { lpId: 'a', score: .9 }, { lpId: 'a', score: .8 }]
  const results = await completeResults(rows, {
    uid: 'user', catalog: [{ id: 'b', number: '10', locationColor: '#102030' }],
    fetchById: async id => { reads.push(id); return { number: '2' } }, showShared: true,
  })
  assert.deepEqual(reads, ['a'])
  assert.equal(results[0].locationColor, '#102030')
  assert.equal(sortResults(results, 'number')[0].number, '2')
  assert.deepEqual(sortResults(results, 'relevance').map(lp => lp.lpId), ['b', 'a', 'a'])
  assert.equal(rows[0].number, undefined)
})

test('Distingue la procedencia de resultados compartidos sin consultar fichas ocultas', async () => {
  const shared = { lpId: 'shared__other__123', ownerUid: 'user', sourceOwnerUid: 'other' }
  assert.equal(semanticRecord(shared, 'user').isShared, true)
  assert.equal(semanticRecord({ lpId: '123', sourceOwnerUid: 'other' }, 'user').lpId, shared.lpId)
  let reads = 0
  const [result] = await completeResults([shared], { uid: 'user', catalog: [], showShared: false,
    fetchById: async () => { reads++ } })
  assert.ok(result.isShared)
  assert.equal(reads, 0)
})

test('Ordena las marcas de tiempo de la respuesta y su copia de sesión', () => {
  const records = [{ createdAt: { _seconds: 2 } }, { createdAt: { seconds: 1 } }]
  assert.equal(sortResults(records, 'createdAt')[0], records[1])
})
