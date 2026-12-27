import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initializeApp } from 'firebase/app'
import { initializeFirestore, connectFirestoreEmulator, collection, doc, setDoc, getDoc, deleteDoc,
  updateDoc, getCountFromServer, query, where, serverTimestamp, terminate } from 'firebase/firestore'

const emulator = process.env.FIRESTORE_EMULATOR_HOST
test('Historial privado y contador personal para un LP compartido', { skip: !emulator }, async t => {
  const [host, port] = emulator.split(':')
  function client(uid) {
    const db = initializeFirestore(initializeApp({ projectId: 'demo-discolp' }, uid || 'anon'), {})
    connectFirestoreEmulator(db, host, Number(port), uid ? { mockUserToken: { sub: uid } } : {})
    t.after(() => terminate(db))
    return collection(db, 'lp_plays')
  }
  const a = client('a'), b = client('b'), anon = client()
  const lpId = 'shared__owner__' + crypto.randomUUID()
  const first = doc(a).id
  const play = { playedByUid: 'a', lpId, playedAt: serverTimestamp() }
  const denied = promise => assert.rejects(promise, { code: 'permission-denied' })
  await setDoc(doc(a, first), play)
  await setDoc(doc(b), { ...play, playedByUid: 'b' })
  assert.ok((await getDoc(doc(a, first))).exists())
  await denied(getDoc(doc(b, first)))
  await denied(getDoc(doc(anon, first)))
  await denied(getCountFromServer(query(a, where('lpId', '==', lpId))))
  const count = await getCountFromServer(query(a, where('playedByUid', '==', 'a'), where('lpId', '==', lpId)))
  assert.equal(count.data().count, 1)
  await denied(setDoc(doc(anon), play))
  await denied(setDoc(doc(b), play))
  await denied(setDoc(doc(a), { ...play, ownerEmail: 'example@example.com' }))
  await denied(setDoc(doc(a), { ...play, playedAt: new Date(0) }))
  await denied(updateDoc(doc(a, first), { lpId: 'other' }))
  await denied(deleteDoc(doc(a, first)))
})
