import { defineStore } from 'pinia'
import { auth, db } from '@/services/firebase'
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDoc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore'
import { deleteObject, getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage'
import { storage } from '@/services/firebase'
import { buildFingerprint } from '@/services/vision'
import { catalogText, searchPredicate } from '@/services/catalogSearch'
import { normalizeLp } from '@/services/lpFields'

const SHARED_ID_PREFIX = 'shared__'

const lpsCollection = () => {
  const user = auth.currentUser
  if (!user) throw new Error('Debes iniciar sesión.')
  return collection(db, `users/${user.uid}/lps`)
}

const userDocRef = (uid) => doc(db, 'users', uid)
const userLpsCollection = (uid) => collection(db, `users/${uid}/lps`)
const userSharedLibraryCollection = (uid) => collection(db, `users/${uid}/shared_library`)
const sharedLibraryDocId = (ownerUid, lpId) => `${ownerUid}__${lpId}`
const buildSharedItemId = (ownerUid, lpId) => `${SHARED_ID_PREFIX}${ownerUid}__${lpId}`
const isSharedItemId = (id = '') => typeof id === 'string' && id.startsWith(SHARED_ID_PREFIX)
const parseLpIdentifier = (id) => {
  const currentUid = auth.currentUser?.uid
  if (!currentUid) throw new Error('Debes iniciar sesión.')
  if (!isSharedItemId(id)) {
    return { ownerUid: currentUid, lpId: id, isShared: false, sharedLibraryId: null }
  }
  const rest = id.slice(SHARED_ID_PREFIX.length)
  const [ownerUid, ...lpParts] = rest.split('__')
  const lpId = lpParts.join('__')
  if (!ownerUid || !lpId) throw new Error('Referencia de LP compartido inválida.')
  return {
    ownerUid,
    lpId,
    isShared: true,
    sharedLibraryId: sharedLibraryDocId(ownerUid, lpId),
  }
}
const lpDocRefFromId = (id) => {
  const parsed = parseLpIdentifier(id)
  return { parsed, ref: doc(userLpsCollection(parsed.ownerUid), parsed.lpId) }
}
const mapLpDoc = (docSnap, extra = {}) => ({ id: docSnap.id, ...normalizeLp(docSnap.data()), ...extra })
const sortLpItems = (items = []) =>
  [...items].sort((a, b) => {
    const artistA = (a.artist || '').toString()
    const artistB = (b.artist || '').toString()
    const byArtist = artistA.localeCompare(artistB)
    if (byArtist !== 0) return byArtist
    return (a.album || '').toString().localeCompare((b.album || '').toString())
  })

const searchIndexDoc = (lpId, { viewerUid, sourceOwnerUid } = {}) => {
  const user = auth.currentUser
  if (!user) throw new Error('Debes iniciar sesión.')
  const resolvedViewerUid = viewerUid || user.uid
  const resolvedSourceOwnerUid = sourceOwnerUid || resolvedViewerUid
  return doc(db, 'lp_search_index', `${resolvedViewerUid}_${resolvedSourceOwnerUid}_${lpId}`)
}

const withFingerprint = (payload = {}) => {
  const fingerprint = buildFingerprint(payload)
  return fingerprint ? { ...payload, fingerprint } : payload
}

const withTimestamps = (payload, { isCreate = false } = {}) => ({
  ...payload,
  ...(isCreate ? { createdAt: serverTimestamp() } : {}),
  updatedAt: serverTimestamp(),
})

const sanitizeExtraImages = (images = []) =>
  (Array.isArray(images) ? images : [])
    .map((image, index) => ({
      id: image?.id || `extra-${Date.now()}-${index}`,
      name: (image?.name || '').toString().trim(),
      url: (image?.url || '').toString().trim(),
    }))
    .filter((image) => image.url || image.name)

const mapSharedLpItem = (lpDoc = {}, pointer = {}) => {
  const ownerUid = pointer.ownerUid || lpDoc.ownerUid
  const lpId = pointer.lpId || lpDoc.id
  return {
    ...lpDoc,
    id: buildSharedItemId(ownerUid, lpId),
    ownerUid: lpDoc.ownerUid || ownerUid,
    sharedSourceOwnerUid: ownerUid,
    sharedSourceLpId: lpId,
    isShared: true,
    shareRole: pointer.role || 'collaborator',
    sharedByUid: pointer.sharedByUid || ownerUid,
    sharedAt: pointer.addedAt || pointer.acceptedAt || null,
  }
}

export const CATALOG_TTL_MS = 5 * 60 * 1000

export const useLpStore = defineStore('lp', {
  state: () => ({
    items: [],
    // La búsqueda reemplaza items. El formulario necesita el catálogo sin filtrar.
    catalog: [],
    catalogUid: null,
    catalogLoadedAt: 0,
    catalogRequest: null,
    loading: false,
  }),
  actions: {
    async fetchAccessibleLps() {
      const user = auth.currentUser
      if (!user?.uid) throw new Error('Debes iniciar sesión.')
      if (this.catalogRequest?.uid === user.uid) return this.catalogRequest.promise
      const promise = this.readAccessibleLps(user).then(records => {
        if (auth.currentUser?.uid !== user.uid || this.catalogRequest?.promise !== promise) return []
        this.catalogLoadedAt = Date.now()
        this.catalogUid = user.uid
        this.catalog = records.slice()
        return records
      }).finally(() => {
        if (this.catalogRequest?.promise === promise) this.catalogRequest = null
      })
      this.catalogRequest = { uid: user.uid, promise }
      return promise
    },
    async readAccessibleLps(user) {
      const [ownSnap, sharedSnap] = await Promise.all([
        getDocs(userLpsCollection(user.uid)),
        getDocs(userSharedLibraryCollection(user.uid)),
      ])

      const ownItems = ownSnap.docs.map((d) =>
        mapLpDoc(d, {
          ownerUid: d.data()?.ownerUid || user.uid,
          isShared: false,
          sharedSourceOwnerUid: null,
          sharedSourceLpId: d.id,
        })
      )

      const pointers = sharedSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((item) => item.ownerUid && item.lpId)
      const sharedDocs = await Promise.all(
        pointers.map(async (pointer) => {
          try {
            const snap = await getDoc(doc(userLpsCollection(pointer.ownerUid), pointer.lpId))
            if (!snap.exists()) return null
            return mapSharedLpItem(mapLpDoc(snap), pointer)
          } catch (err) {
            return null
          }
        })
      )

      return sortLpItems([...ownItems, ...sharedDocs.filter(Boolean)])
    },
    async ensureCatalog() {
      if (this.catalogUid !== auth.currentUser?.uid) await this.fetchAccessibleLps()
    },
    updateCatalog(uid, id, changes) {
      if (uid !== this.catalogUid || uid !== auth.currentUser?.uid) return
      this.catalogLoadedAt = 0
      const index = this.catalog.findIndex(item => item.id === id)
      if (changes === null) {
        if (index >= 0) this.catalog.splice(index, 1)
      } else if (index >= 0) {
        this.catalog[index] = { ...this.catalog[index], ...changes, id }
      } else {
        this.catalog.push({ ...changes, id })
      }
    },
    async fetchAll() {
      this.loading = true
      try {
        this.items = await this.fetchAccessibleLps()
      } finally {
        this.loading = false
      }
    },
    async fetchById(id) {
      const { parsed, ref } = lpDocRefFromId(id)
      const snap = await getDoc(ref)
      if (!snap.exists()) throw new Error('LP no encontrado')
      const data = mapLpDoc(snap)
      if (parsed.isShared) {
        return mapSharedLpItem(data, {
          ownerUid: parsed.ownerUid,
          lpId: parsed.lpId,
        })
      }
      return {
        ...data,
        ownerUid: data.ownerUid || parsed.ownerUid,
        isShared: false,
        sharedSourceOwnerUid: null,
        sharedSourceLpId: snap.id,
      }
    },
    async searchByArtist(artist) {
      // Deprecated in favor of search(term)
      await this.search(artist)
    },
    matchesTerm(lp, term) {
      return searchPredicate(term)(catalogText(lp))
    },
    async search(term) {
      this.loading = true
      try {
        const all = await this.fetchAccessibleLps()
        const filtered = term ? all.filter((lp) => this.matchesTerm(lp, term)) : all
        this.items = filtered
      } finally {
        this.loading = false
      }
    },
    async create(payload) {
      const user = auth.currentUser
      if (!user?.uid) throw new Error('Debes iniciar sesión.')
      const enriched = withTimestamps(
        withFingerprint({
          ...payload,
          ownerUid: user.uid,
          ownerEmail: user.email || '',
          sharedWithUids: Array.isArray(payload.sharedWithUids) ? payload.sharedWithUids : [],
          sharedMembers: Array.isArray(payload.sharedMembers) ? payload.sharedMembers : [],
          currentHolderUid: payload.currentHolderUid || user.uid,
          currentHolderEmail: payload.currentHolderEmail || user.email || '',
        }),
        { isCreate: true }
      )
      const created = await addDoc(lpsCollection(), enriched)
      this.updateCatalog(user.uid, created.id, enriched)
    },
    async update(id, payload) {
      const uid = auth.currentUser?.uid
      const { ref } = lpDocRefFromId(id)
      const enriched = withTimestamps(withFingerprint(payload))
      await updateDoc(ref, enriched)
      this.updateCatalog(uid, id, enriched)
    },
    async remove(id) {
      const user = auth.currentUser
      if (!user?.uid) throw new Error('Debes iniciar sesión.')
      const { parsed, ref } = lpDocRefFromId(id)
      if (parsed.isShared && parsed.ownerUid !== user.uid) {
        await deleteDoc(doc(userSharedLibraryCollection(user.uid), parsed.sharedLibraryId))
        this.updateCatalog(user.uid, id, null)
        return
      }
      await deleteDoc(ref)
      this.updateCatalog(user.uid, id, null)
      await deleteDoc(searchIndexDoc(parsed.lpId))
    },
    async deleteFileByUrl(url, { ownerUid, lpId }) {
      if (!url) return
      try {
        const fileRef = storageRef(storage, url)
        // Una URL de un disco compartido nunca debe borrar una foto de Mi colección.
        const prefixes = [`users/${ownerUid}/lps/${lpId}/`, `lps/${lpId}/`]
        if (fileRef.bucket !== storageRef(storage).bucket ||
            !prefixes.some(prefix => fileRef.fullPath === prefix + fileRef.name)) {
          throw new Error('La imagen no pertenece a la carpeta de este disco.')
        }
        await deleteObject(fileRef)
      } catch (err) {
        if (err?.code === 'storage/object-not-found') return
        throw err
      }
    },
    async removeWithAssets(id, imageUrls = []) {
      const uid = auth.currentUser?.uid
      const { parsed, ref } = lpDocRefFromId(id)
      const uniqueUrls = Array.from(new Set(imageUrls.filter(Boolean)))
      if (uniqueUrls.length) {
        for (const url of uniqueUrls) {
          await this.deleteFileByUrl(url, parsed)
        }
      }
      await deleteDoc(ref)
      this.updateCatalog(uid, id, null)
      await deleteDoc(searchIndexDoc(parsed.lpId))
    },
    async removeImage(id, field, url) {
      if (!id || !field) throw new Error('Datos incompletos para eliminar imagen.')
      const { parsed, ref } = lpDocRefFromId(id)
      await this.deleteFileByUrl(url, parsed)
      await updateDoc(ref, withTimestamps({ [field]: '' }))
    },
    async removeExtraImage(id, imageId, imageUrl) {
      if (!id || !imageId) throw new Error('Datos incompletos para eliminar imagen adicional.')
      const { parsed, ref: lpRef } = lpDocRefFromId(id)
      const snap = await getDoc(lpRef)
      if (!snap.exists()) throw new Error('LP no encontrado')
      const data = snap.data() || {}
      const current = Array.isArray(data.extraImages) ? data.extraImages : []
      const next = current.filter((image) => image?.id !== imageId)
      if (imageUrl) {
        await this.deleteFileByUrl(imageUrl, parsed)
      }
      await updateDoc(lpRef, withTimestamps({ extraImages: next }))
      this.catalogLoadedAt = 0
    },
    async findDuplicates(fingerprint, excludeId = null) {
      if (!fingerprint) return []
      const uid = auth.currentUser?.uid
      if (!uid) throw new Error('Debes iniciar sesión.')
      if (this.catalogUid !== uid || Date.now() - this.catalogLoadedAt >= CATALOG_TTL_MS) {
        await this.fetchAccessibleLps()
      }
      if (this.catalogUid !== uid || auth.currentUser?.uid !== uid) return []
      return this.catalog.filter(item => item.id !== excludeId && item.fingerprint === fingerprint)
    },
    async uploadFile(path, file) {
      const fileRef = storageRef(storage, path)
      await uploadBytes(fileRef, file)
      return getDownloadURL(fileRef)
    },
    async updateWithImages(id, payload, files = {}) {
      const uid = auth.currentUser?.uid
      const { parsed, ref } = lpDocRefFromId(id)
      const updates = withTimestamps(withFingerprint(payload))
      // Un formulario compartido puede tener permisos desactualizados.
      if (parsed.isShared) {
        for (const key of ['ownerUid', 'ownerEmail', 'sharedWithUids', 'sharedMembers']) delete updates[key]
      }
      if (files.sideA) {
        updates.sideAUrl = await this.uploadFile(`users/${parsed.ownerUid}/lps/${parsed.lpId}/sideA-${files.sideA.name}`, files.sideA)
      }
      if (files.sideB) {
        updates.sideBUrl = await this.uploadFile(`users/${parsed.ownerUid}/lps/${parsed.lpId}/sideB-${files.sideB.name}`, files.sideB)
      }
      if (files.coverFront) {
        updates.coverFrontUrl = await this.uploadFile(
          `users/${parsed.ownerUid}/lps/${parsed.lpId}/cover-front-${files.coverFront.name}`,
          files.coverFront
        )
      }
      if (files.coverBack) {
        updates.coverBackUrl = await this.uploadFile(`users/${parsed.ownerUid}/lps/${parsed.lpId}/cover-back-${files.coverBack.name}`, files.coverBack)
      }
      if (files.innerSleeve) {
        updates.innerSleeveUrl = await this.uploadFile(
          `users/${parsed.ownerUid}/lps/${parsed.lpId}/inner-sleeve-${files.innerSleeve.name}`,
          files.innerSleeve
        )
      }
      let extraImages = sanitizeExtraImages(payload.extraImages)
      if (Array.isArray(files.extraImages) && files.extraImages.length) {
        for (const image of files.extraImages) {
          if (!image?.file) continue
          const imageId = image.id || `extra-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
          const imageName = (image.name || '').toString().trim()
          const fileUrl = await this.uploadFile(`users/${parsed.ownerUid}/lps/${parsed.lpId}/extra-${imageId}-${image.file.name}`, image.file)
          const idx = extraImages.findIndex((item) => item.id === imageId)
          const nextValue = { id: imageId, name: imageName, url: fileUrl }
          if (idx >= 0) {
            extraImages[idx] = nextValue
          } else {
            extraImages.push(nextValue)
          }
        }
      }
      updates.extraImages = extraImages.filter((image) => image.url)
      await updateDoc(ref, updates)
      this.updateCatalog(uid, id, updates)
      return updates
    },
    async createWithImages(payload, files = {}) {
      const user = auth.currentUser
      if (!user?.uid) throw new Error('Debes iniciar sesión.')
      const sanitizedPayload = { ...payload, extraImages: sanitizeExtraImages(payload.extraImages) }
      const basePayload = withTimestamps(
        withFingerprint({
          ...sanitizedPayload,
          ownerUid: user.uid,
          ownerEmail: user.email || '',
          sharedWithUids: Array.isArray(payload.sharedWithUids) ? payload.sharedWithUids : [],
          sharedMembers: Array.isArray(payload.sharedMembers) ? payload.sharedMembers : [],
          currentHolderUid: payload.currentHolderUid || user.uid,
          currentHolderEmail: payload.currentHolderEmail || user.email || '',
        }),
        { isCreate: true }
      )
      const docRef = await addDoc(lpsCollection(), basePayload)
      this.updateCatalog(user.uid, docRef.id, basePayload)
      const uploads = {}
      if (files.sideA) {
        uploads.sideAUrl = await this.uploadFile(`users/${user.uid}/lps/${docRef.id}/sideA-${files.sideA.name}`, files.sideA)
      }
      if (files.sideB) {
        uploads.sideBUrl = await this.uploadFile(`users/${user.uid}/lps/${docRef.id}/sideB-${files.sideB.name}`, files.sideB)
      }
      if (files.coverFront) {
        uploads.coverFrontUrl = await this.uploadFile(
          `users/${user.uid}/lps/${docRef.id}/cover-front-${files.coverFront.name}`,
          files.coverFront
        )
      }
      if (files.coverBack) {
        uploads.coverBackUrl = await this.uploadFile(
          `users/${user.uid}/lps/${docRef.id}/cover-back-${files.coverBack.name}`,
          files.coverBack
        )
      }
      if (files.innerSleeve) {
        uploads.innerSleeveUrl = await this.uploadFile(
          `users/${user.uid}/lps/${docRef.id}/inner-sleeve-${files.innerSleeve.name}`,
          files.innerSleeve
        )
      }
      let extraImages = sanitizeExtraImages(payload.extraImages)
      if (Array.isArray(files.extraImages) && files.extraImages.length) {
        for (const image of files.extraImages) {
          if (!image?.file) continue
          const imageId = image.id || `extra-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
          const imageName = (image.name || '').toString().trim()
          const fileUrl = await this.uploadFile(`users/${user.uid}/lps/${docRef.id}/extra-${imageId}-${image.file.name}`, image.file)
          const idx = extraImages.findIndex((item) => item.id === imageId)
          const nextValue = { id: imageId, name: imageName, url: fileUrl }
          if (idx >= 0) {
            extraImages[idx] = nextValue
          } else {
            extraImages.push(nextValue)
          }
        }
      }
      uploads.extraImages = extraImages.filter((image) => image.url)
      if (Object.keys(uploads).length) {
        await updateDoc(doc(lpsCollection(), docRef.id), uploads)
      }
      return { id: docRef.id, ...basePayload, ...uploads }
    },
  },
})
