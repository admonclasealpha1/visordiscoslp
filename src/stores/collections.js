import { defineStore } from 'pinia'
import { auth, db } from '@/services/firebase'
import {
  addDoc,
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore'

const collectionsCollection = () => {
  const user = auth.currentUser
  if (!user) throw new Error('Debes iniciar sesión.')
  return collection(db, `users/${user.uid}/collections`)
}

const lpsCollection = () => {
  const user = auth.currentUser
  if (!user) throw new Error('Debes iniciar sesión.')
  return collection(db, `users/${user.uid}/lps`)
}

const withTimestamps = (payload, { isCreate = false } = {}) => ({
  ...payload,
  ...(isCreate ? { createdAt: serverTimestamp() } : {}),
  updatedAt: serverTimestamp(),
})

export const useCollectionStore = defineStore('collections', {
  state: () => ({
    items: [],
    loading: false,
  }),
  actions: {
    async fetchAll() {
      this.loading = true
      try {
        const snap = await getDocs(query(collectionsCollection(), orderBy('name')))
        this.items = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      } finally {
        this.loading = false
      }
    },
    async create(payload) {
      const normalized = {
        name: (payload?.name || '').trim(),
        expectedCount: Number(payload?.expectedCount) || 0,
        notes: (payload?.notes || '').trim(),
      }
      if (!normalized.name) throw new Error('El nombre de la colección es obligatorio.')
      const enriched = withTimestamps(normalized, { isCreate: true })
      const docRef = await addDoc(collectionsCollection(), enriched)
      const created = { id: docRef.id, ...enriched }
      this.items = [...this.items, created].sort((a, b) => a.name.localeCompare(b.name))
      return created
    },
    async update(id, payload, { syncLpNames = false } = {}) {
      if (!id) throw new Error('Colección inválida.')
      const normalized = {
        name: (payload?.name || '').trim(),
        expectedCount: Number(payload?.expectedCount) || 0,
        notes: (payload?.notes || '').trim(),
      }
      if (!normalized.name) throw new Error('El nombre de la colección es obligatorio.')
      const enriched = withTimestamps(normalized)
      await updateDoc(doc(collectionsCollection(), id), enriched)
      this.items = this.items.map((item) => (item.id === id ? { ...item, ...enriched } : item))
      if (syncLpNames) {
        const q = query(lpsCollection(), where('collectionId', '==', id))
        const snap = await getDocs(q)
        await Promise.all(
          snap.docs.map((d) => updateDoc(doc(lpsCollection(), d.id), withTimestamps({ collectionName: normalized.name })))
        )
      }
      return enriched
    },
  },
})
