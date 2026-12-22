import { getStorage } from 'firebase/storage'
import { getFunctions } from 'firebase/functions'
import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

const firebaseConfig = {
  apiKey: 'AIzaSyCdcOi_GYOk_dGjwEfsymr6YaOgEUwHsJM',
  authDomain: 'studio-6110930222-10c6c.firebaseapp.com',
  projectId: 'studio-6110930222-10c6c',
  storageBucket: 'studio-6110930222-10c6c.firebasestorage.app',
  messagingSenderId: '80816093388',
  appId: '1:80816093388:web:4fb80e7620576818e4ea69'
}

const app = initializeApp(firebaseConfig)

export const auth = getAuth(app)
export const db = getFirestore(app)

export const storage = getStorage(app)
export const functions = getFunctions(app)
export const functionsBase = 'https://us-central1-' + firebaseConfig.projectId + '.cloudfunctions.net'
