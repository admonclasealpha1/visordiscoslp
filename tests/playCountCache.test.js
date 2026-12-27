import test from 'node:test'
import assert from 'node:assert/strict'
import { createPlayCountCache } from '../src/services/playCountCache.js'

test('Reutiliza consultas simultáneas, incluso si el total es cero', async () => {
  let calls = 0
  const cache = createPlayCountCache(async () => calls++)
  const first = cache.read('a', 'shared__x__lp')
  const second = cache.read('a', 'shared__x__lp')
  assert.equal(first, second)
  assert.equal(await first, 0)
  assert.equal(await cache.read('a', 'shared__x__lp'), 0)
  assert.equal(calls, 1)
})

test('Separa cuentas y descarta el total al registrar, sincronizar o vencer el plazo', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 })
  let calls = 0
  const cache = createPlayCountCache(async () => ++calls, 100)
  assert.equal(await cache.read('a', 'lp'), 1)
  assert.equal(await cache.read('b', 'lp'), 2)
  cache.invalidate('a', 'lp')
  assert.equal(await cache.read('b', 'lp'), 2)
  cache.invalidate('b', 'lp')
  assert.equal(await cache.read('b', 'lp'), 3)
  t.mock.timers.tick(101)
  assert.equal(await cache.read('b', 'lp'), 4)
  cache.clear()
  assert.equal(await cache.read('b', 'lp'), 5)
})

test('Una consulta anterior no sobrescribe una nueva y los errores admiten reintento', async () => {
  let calls = 0
  let finish
  const cache = createPlayCountCache(async () => {
    calls++
    if (calls === 1) return new Promise(resolve => { finish = resolve })
    if (calls === 2) throw new Error('Sin conexión')
    return 7
  })
  const old = cache.read('a', 'lp')
  cache.invalidate('a', 'lp')
  await assert.rejects(cache.read('a', 'lp'), /Sin conexión/)
  assert.equal(await cache.read('a', 'lp'), 7)
  finish(6)
  await old
  assert.equal(await cache.read('a', 'lp'), 7)
  assert.equal(calls, 3)
})
