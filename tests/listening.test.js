import test from 'node:test'
import assert from 'node:assert/strict'
import { createSession, matchTrack } from '../src/services/listening.js'

const track = { title: 'Canción', number: 2, side: 'B' }
const lp = { id: 'shared__owner__lp', artist: 'Artista', tracks: [track, {title: 'Otra'}] }
const song = { title: 'CANCION!', artist: 'artista' }

test('Solo asocia pistas únicas con artista y título coincidentes', () => {
  assert.equal(matchTrack(lp, song), track)
  assert.equal(matchTrack(lp, { ...song, artist: 'Otro' }), null)
  assert.equal(matchTrack({ ...lp, tracks: [track, track] }, song), null)
  assert.equal(matchTrack({ ...lp, tracks: [] }, song), null)
})

test('Una reproducción por sesión, incluso con consultas simultáneas', async () => {
  const plays = []
  const session = createSession(lp, record => plays.push(record.id))
  await session.recognize({ ...song, title: 'Desconocida' }, 0)
  assert.equal(plays.length, 0)
  await Promise.all([session.recognize(song, 60), session.recognize(song, 120)])
  await session.recognize({ ...song, title: 'Otra' }, 180)
  assert.deepEqual(plays, [lp.id])
  assert.equal(session.cues.length, 3)
  assert.equal(session.cues[1].side, 'B')
  assert.equal(session.cues[1].number, 2)
})
