import {
  addDoc,
  collection,
  getCountFromServer,
  query,
  serverTimestamp,
  where
} from 'firebase/firestore'
import { createPlayCountCache } from './playCountCache'
import { db, auth } from './firebase'

// IMPORTANT: this is the ONLY collection the shelf writes to.
const PLAYS_COLLECTION = 'lp_plays'

const playCounts = createPlayCountCache(async (uid, lpId) => {
  const ref = collection(db, PLAYS_COLLECTION)
  const q = query(ref, where('playedByUid', '==', uid), where('lpId', '==', lpId))
  const snap = await getCountFromServer(q)
  return snap.data().count || 0
})

export const clearPlayCounts = playCounts.clear

export async function getPlayCount(lpId) {
  const uid = auth.currentUser?.uid
  if (!uid) throw new Error('Debes iniciar sesión para consultar tus reproducciones.')
  const total = await playCounts.read(uid, lpId)
  if (uid !== auth.currentUser?.uid) throw new Error('La sesión ha cambiado.')
  return total
}

export async function registerPlay(lp) {
  const user = auth.currentUser
  if (!user) {
    throw new Error('Debes iniciar sesión para registrar una reproducción.')
  }
  // Write ONLY to lp_plays collection (separate from lps catalog).
  const ref = collection(db, PLAYS_COLLECTION)
  await addDoc(ref, {
    lpId: lp.id,
    playedByUid: user.uid,
    playedAt: serverTimestamp()
  })
  playCounts.invalidate(user.uid, lp.id)
}
