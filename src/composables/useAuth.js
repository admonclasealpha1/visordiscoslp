import { ref } from 'vue'
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { auth } from '../services/firebase'

const user = ref(null)
const authReady = ref(false)
let initialized = false

export function useAuth() {
  if (!initialized) {
    initialized = true
    onAuthStateChanged(auth, (u) => {
      user.value = u
      authReady.value = true
    })
  }

  async function login(email, password) {
    const cred = await signInWithEmailAndPassword(auth, email, password)
    return cred.user
  }

  async function logout() {
    await signOut(auth)
  }

  return { user, authReady, login, logout }
}
