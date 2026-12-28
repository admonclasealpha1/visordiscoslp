import { defineStore } from 'pinia'
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth'
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { normalizePreferences } from '@/services/preferences'
import { setAccountTheme, useTheme } from '@/composables/useTheme'
import { auth, db } from '@/services/firebase'

const userProfileRef = (uid) => doc(db, 'users', uid)
function clearSearchHistory() {
  try {
    for (const key of ['homeViewSearchState:v1', 'shelfSearchState:v1', 'semanticSearchViewState:v1']) {
      sessionStorage.removeItem(key)
    }
  } catch { /* El navegador puede bloquear el almacenamiento de sesión. */ }
}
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
    profile: {},
    profileUid: '',
    preferencesUid: '',
    preferences: normalizePreferences(),
    error: '',
  }),
  actions: {
    init() {
      onAuthStateChanged(auth, user => {
        if (!user || (this.preferencesUid && user.uid !== this.preferencesUid)) {
          clearSearchHistory()
          this.profile = {}
          this.preferencesUid = ''
          this.preferences = normalizePreferences()
          setAccountTheme(null)
        }
        this.user = user
        this.initializing = false
        if (!user) this.profileUid = ''
      })
    },
    async loadPreferences() {
      const user = auth.currentUser
      if (!user || this.preferencesUid === user.uid) return
      const snapshot = await getDoc(userProfileRef(user.uid))
      if (auth.currentUser !== user) return
      this.profile = snapshot.data()?.profile || {}
      const saved = snapshot.data()?.preferences
      this.preferences = normalizePreferences(saved, useTheme().preference.value)
      if (!this.preferences.rememberSearch) clearSearchHistory()
      this.preferencesUid = user.uid
      setAccountTheme(this.preferences.theme)
    },
    async savePreferences(uid, changes) {
      if (!uid || auth.currentUser?.uid !== uid || uid !== this.preferencesUid) {
        throw new Error('Sesión inválida')
      }
      const next = normalizePreferences({ ...this.preferences, ...changes })
      const patch = Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== this.preferences[key]))
      if (!Object.keys(patch).length) return
      await setDoc(userProfileRef(uid), { preferences: patch, updatedAt: serverTimestamp() }, { merge: true })
      if (auth.currentUser?.uid !== uid || uid !== this.preferencesUid) return
      this.preferences = { ...this.preferences, ...patch }
      if (!this.preferences.rememberSearch) clearSearchHistory()
      setAccountTheme(this.preferences.theme)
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
