import { defineStore } from 'pinia'
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth'
import { doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { auth, db } from '@/services/firebase'

const userProfileRef = (uid) => doc(db, 'users', uid)
const ensureUserProfile = async (user) => {
  if (!user?.uid) return
  await setDoc(
    userProfileRef(user.uid),
    {
      email: user.email || '',
      emailLower: (user.email || '').toLowerCase(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  )
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null,
    initializing: true,
    profileUid: '',
    error: '',
  }),
  actions: {
    init() {
      onAuthStateChanged(auth, user => {
        this.user = user
        this.initializing = false
        if (!user) this.profileUid = ''
      })
    },
    async prepareProfile() {
      const user = auth.currentUser
      if (!user || this.profileUid === user.uid) return
      try {
        await ensureUserProfile(user)
        this.profileUid = user.uid
      } catch (error) {
        console.warn('Perfil pendiente de sincronización', error.code)
      }
    },
    async signIn(email, password) {
      this.error = ''
      const cred = await signInWithEmailAndPassword(auth, email, password)
      return cred.user
    },
    async signUp(email, password) {
      this.error = ''
      const cred = await createUserWithEmailAndPassword(auth, email, password)
      return cred.user
    },
    async logout() {
      await signOut(auth)
      this.user = null
    },
  },
})
