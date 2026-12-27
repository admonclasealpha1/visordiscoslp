import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initializeApp, deleteApp } from 'firebase/app'
import { getFirestore, connectFirestoreEmulator, doc, collection, getDocs, getDocFromServer,
  setDoc, updateDoc, deleteDoc, query, where, terminate } from 'firebase/firestore'
import { getStorage, connectStorageEmulator, ref, uploadBytes, getBytes, deleteObject,
  getDownloadURL, listAll } from 'firebase/storage'

const projectId = 'demo-discolp'
const bucket = projectId + '.appspot.com'
const fsHost = process.env.FIRESTORE_EMULATOR_HOST
const stHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST
const denied = promise => assert.rejects(promise, { code: 'permission-denied' })
const blocked = promise => assert.rejects(promise, { code: /^storage\/(unauthorized|unauthenticated)$/ })
const upload = (file, type = 'image/webp', size = 5) =>
  uploadBytes(file, new Uint8Array(size), { contentType: type })

test('Privacidad de Mi colección y permisos de LPs', { skip: !fsHost || !stHost }, async t => {
  for (const host of [fsHost, stHost]) assert.match(host, /^127\.0\.0\.1:\d+$/)
  function client(uid, provider = 'password') {
    const app = initializeApp({ projectId, storageBucket: bucket }, uid || 'visitor')
    const db = getFirestore(app)
    const store = getStorage(app)
    const options = uid ? { mockUserToken: { sub: uid, firebase: { sign_in_provider: provider, identities: {} } } } : {}
    connectFirestoreEmulator(db, '127.0.0.1', Number(fsHost.split(':')[1]), options)
    connectStorageEmulator(store, '127.0.0.1', Number(stHost.split(':')[1]), options)
    t.after(async () => { await terminate(db); await deleteApp(app) })
    return {
      doc: path => doc(db, path),
      list: path => collection(db, path),
      file: path => ref(store, path),
    }
  }
  const owner = client('alice'), member = client('bob'), other = client('carol')
  const guest = client(), anonymous = client('anon', 'anonymous')
  const root = 'users/alice/physicalCollection'
  const album = 'users/alice/lps/record'
  const base = { ownerUid: 'alice', sharedWithUids: ['bob'], album: 'Prueba' }
  await setDoc(owner.doc(album), base)

  await t.test('Sólo el propietario gestiona la colección, los espacios, los equipos y sus fotos', async () => {
    for (const path of ['main', 'main/rooms/sala', 'main/devices/player', 'main/photos/cover']) {
      const key = root + '/' + path
      await setDoc(owner.doc(key), { name: 'Privado' })
      await updateDoc(owner.doc(key), { name: 'Actualizado' })
      assert.equal((await getDocFromServer(owner.doc(key))).data().name, 'Actualizado')
      for (const user of [member, other, guest]) {
        await denied(getDocFromServer(user.doc(key)))
        await denied(setDoc(user.doc(key), { name: 'Otro' }))
        await denied(deleteDoc(user.doc(key)))
      }
      await deleteDoc(owner.doc(key))
      await denied(setDoc(member.doc(key), { name: 'Otro' }))
    }
    const rooms = root + '/main/rooms'
    await getDocs(owner.list(rooms))
    await denied(getDocs(member.list(rooms)))
    await denied(setDoc(anonymous.doc('users/anon/physicalCollection/main'), { name: 'Anónimo' }))
    await denied(setDoc(owner.doc(root + '/main/unknown/item'), { name: 'Desconocido' }))
  })

  await t.test('Portada, espacios y equipos privados, incluidas miniaturas y enlaces', async () => {
    for (const area of ['cover', 'rooms', 'devices']) {
      for (const version of ['photo.webp', 'thumb.webp']) {
        const key = root + '/' + area + '/photo1/' + version
        const file = owner.file(key)
        await upload(file)
        await upload(file, 'image/webp', 10)
        assert.equal((await getBytes(file)).byteLength, 10)
        for (const user of [member, other, guest]) {
          await blocked(getBytes(user.file(key)))
          await blocked(getDownloadURL(user.file(key)))
          await blocked(upload(user.file(key)))
          await blocked(deleteObject(user.file(key)))
        }
        await deleteObject(file)
        await blocked(upload(member.file(key)))
      }
    }
    await blocked(listAll(member.file(root)))
    await blocked(listAll(guest.file('')))
    await blocked(upload(anonymous.file('users/anon/physicalCollection/cover/test/photo.webp')))
  })

  await t.test('Se rechazan formatos, tamaños y rutas no previstos', async () => {
    const folder = root + '/rooms/photo1/'
    const photo = owner.file(folder + 'photo.webp')
    await blocked(upload(photo, 'text/plain'))
    await blocked(upload(photo, 'image/webp', 0))
    await blocked(upload(photo, 'image/webp', 5 * 1024 * 1024 + 1))
    await blocked(upload(owner.file(folder + 'thumb.webp'), 'image/webp', 256 * 1024 + 1))
    await blocked(upload(owner.file(folder + 'otro.webp')))
    await blocked(upload(owner.file('otros/image.webp')))
  })

  await t.test('Un colaborador edita el LP pero no cambia su propietario ni comparte con terceros', async () => {
    await setDoc(owner.doc(album), base)
    assert.ok((await getDocFromServer(member.doc(album))).exists())
    await updateDoc(member.doc(album), { album: 'Cambio', currentHolderUid: 'bob' })
    for (const change of [{ ownerUid: 'bob' }, { sharedWithUids: ['carol'] }, { sharedMembers: [] }]) {
      await denied(updateDoc(member.doc(album), change))
    }
    await denied(deleteDoc(member.doc(album)))
    await denied(getDocFromServer(other.doc(album)))
    await denied(getDocFromServer(guest.doc(album)))
    await setDoc(other.doc('users/carol/shared_library/alice__record'), { ownerUid: 'alice', lpId: 'record' })
    await denied(getDocFromServer(other.doc(album)))
    await denied(setDoc(member.doc('lp_storage_owners/record'), { ownerUid: 'bob' }))
  })

  await t.test('Fotos del LP compartido y revocación del acceso', async () => {
    await setDoc(owner.doc(album), base)
    const path = album + '/cover.jpg'
    await upload(owner.file(path), 'image/jpeg')
    await getBytes(member.file(path))
    await upload(member.file(path), 'image/jpeg')
    await blocked(getBytes(other.file(path)))
    await blocked(upload(other.file(path)))
    await blocked(deleteObject(other.file(path)))
    await blocked(getBytes(guest.file(path)))
    await deleteObject(member.file(path))
    await upload(member.file(path))
    await updateDoc(owner.doc(album), { sharedWithUids: [] })
    await denied(getDocFromServer(member.doc(album)))
    await blocked(getBytes(member.file(path)))
    await blocked(upload(member.file(path)))
    await deleteObject(owner.file(path))
  })

  // Datos de servidor sintéticos, sólo en los dos emuladores de loopback.
  async function seedDocument(path, values) {
    const fields = Object.fromEntries(Object.entries(values).map(([key, value]) => [
      key, Array.isArray(value) ? { arrayValue: { values: value.map(stringValue => ({ stringValue })) } } : { stringValue: value },
    ]))
    const response = await fetch(`http://${fsHost}/v1/projects/${projectId}/databases/(default)/documents/${path}`, {
      method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
    })
    assert.ok(response.ok, await response.text())
  }

  await t.test('Las invitaciones se consultan por destinatario y se resuelven sólo desde el servidor', async () => {
    const path = 'lp_share_invites/demo'
    await seedDocument(path, { ownerUid: 'alice', targetUid: 'bob', status: 'pending', lpId: 'record' })
    const pending = query(member.list('lp_share_invites'), where('targetUid', '==', 'bob'), where('status', '==', 'pending'))
    assert.equal((await getDocs(pending)).size, 1)
    assert.ok((await getDocFromServer(owner.doc(path))).exists())
    await denied(getDocFromServer(other.doc(path)))
    await denied(updateDoc(member.doc(path), { status: 'accepted' }))
    await denied(updateDoc(owner.doc(path), { targetUid: 'carol' }))
    await seedDocument('users/bob/shared_library/alice__record', { ownerUid: 'alice', lpId: 'record' })
    assert.equal((await getDocs(member.list('users/bob/shared_library'))).size, 1)
    await denied(getDocs(other.list('users/bob/shared_library')))
    await deleteDoc(member.doc('users/bob/shared_library/alice__record'))
  })

  await t.test('Fotos antiguas con índice de propietario y sin acceso por coincidencia de ID', async () => {
    await setDoc(owner.doc(album), base)
    await setDoc(other.doc('users/carol/lps/record'), { ownerUid: 'carol', sharedWithUids: [] })
    const path = 'lps/record/cover.jpg'
    const response = await fetch(`http://${stHost}/v0/b/${bucket}/o?uploadType=media&name=${encodeURIComponent(path)}`, {
      method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'image/jpeg' },
      body: new Uint8Array(10),
    })
    assert.ok(response.ok, await response.text())
    await seedDocument('lp_storage_owners/record', { ownerUid: 'alice', files: ['other.jpg'] })
    await blocked(getBytes(owner.file(path)))
    await blocked(deleteObject(member.file(path)))
    await seedDocument('lp_storage_owners/record', { ownerUid: 'alice', files: ['cover.jpg'] })
    await denied(getDocFromServer(member.doc('lp_storage_owners/record')))
    await getBytes(owner.file(path))
    await getBytes(member.file(path))
    await blocked(getBytes(other.file(path)))
    await blocked(deleteObject(other.file(path)))
    await blocked(upload(member.file(path)))
    await updateDoc(owner.doc(album), { sharedWithUids: [] })
    await blocked(getBytes(member.file(path)))
    await deleteObject(owner.file(path))
  })
})
