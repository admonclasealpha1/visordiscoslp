import {
  addDoc,
  collection,
  getCountFromServer,
  query,
  serverTimestamp,
  where
} from 'firebase/firestore'
import { db, auth } from './firebase'

// IMPORTANT: this is the ONLY collection the shelf writes to.
const PLAYS_COLLECTION = 'lp_plays'

export async function getPlayCount(lpId) {
  const ref = collection(db, PLAYS_COLLECTION)
  const q = query(ref, where('lpId', '==', lpId))
  const snap = await getCountFromServer(q)
  return snap.data().count || 0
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
    album: lp.title || '',
    artist: lp.artist || '',
    locationCode: lp.locationCode || lp.code || '',
    ownerUid: lp.ownerUid || '',
    ownerEmail: lp.ownerEmail || '',
    playedByUid: user.uid,
    playedByEmail: user.email || '',
    playedAt: serverTimestamp()
  })
}
