import { connectStorageEmulator, getStorage } from 'firebase/storage'
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions'
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, initializeAuth, indexedDBLocalPersistence, browserLocalPersistence } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'

const firebaseConfig = {
  apiKey: 'AIzaSyCdcOi_GYOk_dGjwEfsymr6YaOgEUwHsJM',
  authDomain: 'studio-6110930222-10c6c.firebaseapp.com',
  projectId: 'studio-6110930222-10c6c',
  storageBucket: 'studio-6110930222-10c6c.firebasestorage.app',
  messagingSenderId: '80816093388',
  appId: '1:80816093388:web:4fb80e7620576818e4ea69'
}

export const collectionDemo = import.meta.env.MODE === 'collection-emulator'
const app = initializeApp(collectionDemo ? {
  projectId: 'demo-discolp',
  apiKey: 'demo-discolp',
  authDomain: 'demo-discolp.firebaseapp.com',
  storageBucket: 'demo-discolp.appspot.com',
} : firebaseConfig)

// En pruebas sólo se usa correo y contraseña. Evita la carga externa para OAuth.
export const auth = collectionDemo
  ? initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })
  : getAuth(app)
export const db = getFirestore(app)

export const storage = getStorage(app)
export const functions = getFunctions(app)
if (collectionDemo) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099')
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  connectStorageEmulator(storage, '127.0.0.1', 9199)
  connectFunctionsEmulator(functions, '127.0.0.1', 5001)
}

export const functionsBase = collectionDemo ? 'http://127.0.0.1:5001/demo-discolp/us-central1' : 'https://us-central1-' + firebaseConfig.projectId + '.cloudfunctions.net'
