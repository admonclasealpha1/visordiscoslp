import test from 'node:test'
import assert from 'node:assert/strict'
import { evictions, photoScope } from '../src/services/photoCache.js'
import { obsoleteFiles, photoPath } from '../src/services/collectionPhotos.js'

const day = 86400000
const now = 10 * day
const entry = (key, age, size = 1) => ({ key, used: now - age, created: now - age, size })

test('La caché caduca a los siete días y descarta fotos retiradas de la colección', () => {
  const expired = entry('antigua', 7 * day)
  const current = entry('vigente', day)
  const removed = entry('borrada', 0)
  assert.deepEqual(evictions([expired, current, removed], now, new Set(['antigua', 'vigente'])), [removed, expired])
})

test('Se conservan los archivos usados más recientemente dentro de 40 MiB y 300 entradas', () => {
  const older = entry('anterior', 2, 20 * 1024 * 1024)
  const newer = entry('reciente', 1, 20 * 1024 * 1024)
  assert.deepEqual(evictions([older, newer], now), [])
  assert.deepEqual(evictions([older, newer, entry('miniatura', 0)], now), [older])
  const group = Array.from({ length: 301 }, (_, i) => entry(String(i), i))
  assert.deepEqual(evictions(group, now), [group[300]])
})

test('Los archivos de cada usuario y proyecto se mantienen separados', () => {
  const store = projectId => ({ app: { options: { projectId } } })
  assert.notEqual(photoScope(store('demo'), 'a'), photoScope(store('demo'), 'b'))
  assert.notEqual(photoScope(store('demo'), 'a'), photoScope(store('otro'), 'a'))
  assert.throws(() => photoPath('a', 'lps/disco/portada'))
  assert.throws(() => photoPath('a', 'rooms/../devices'))
})

test('La limpieza conserva ambas versiones de cualquier foto aún referenciada', () => {
  const data = { photo: 'portada', rooms: [{ photos: ['sala', 'estudio'] }], devices: [{ photo: 'equipo' }] }
  const files = ['portada', 'sala', 'estudio', 'equipo', 'retirada'].flatMap(key =>
    [true, false].map(thumb => ({ key, thumb })))
  assert.deepEqual(obsoleteFiles(files, data), files.slice(-2))
  assert.deepEqual(obsoleteFiles([files.at(-1)], data), [files.at(-1)])
})
