<script setup>
import { ref, shallowRef, onBeforeUnmount } from 'vue'
import { auth, db, storage } from '@/services/firebase'
import { downloadPhoto, verifyImportedPhotos } from '@/services/collectionPhotos'
import { createBackup, readBackup, planImport } from '@/services/collectionBackup'
import { originalCollection, saveCollection, syncEnabled, verifyCollection } from '@/services/physicalCollection'

const props = defineProps({ uid: String, data: Object, disabled: Boolean })
const emit = defineEmits(['saved', 'refresh'])
const modal = ref()
const mode = ref('export')
const legacy = shallowRef()
const plan = shallowRef()
const file = shallowRef()
const password = ref('')
const repeat = ref('')
const progress = ref('')
const message = ref('')
const error = ref('')
const confirmed = ref(false)
const account = JSON.stringify([db.app.options.projectId, props.uid])
let active = true
onBeforeUnmount(() => { active = false })

function session() {
  if (!active || auth.currentUser?.uid !== props.uid) throw new Error('La sesión ha cambiado.')
}
function resolve(key) {
  session()
  return downloadPhoto(storage, props.uid, key, false)
}
function reset() {
  password.value = repeat.value = message.value = error.value = ''
  plan.value = file.value = undefined
  confirmed.value = false
}
async function open() {
  reset()
  mode.value = 'export'
  legacy.value = undefined
  modal.value.showModal()
  if (syncEnabled) {
    try { legacy.value = await originalCollection(props.uid) }
    catch { error.value = 'No se pudo consultar la colección anterior de este navegador.' }
  }
}
function download(blob) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.href = url
  link.download = 'DiscoLP-' + new Date().toISOString().replace(/[:.]/g, '-') + '.discolp'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
async function prepare() {
  if (progress.value) return
  error.value = message.value = ''
  try {
    session()
    let archive = file.value
    if (mode.value !== 'restore') {
      if (password.value !== repeat.value) throw new Error('Las contraseñas no coinciden.')
      progress.value = 'Reuniendo datos y fotos completas…'
      archive = await createBackup(mode.value === 'legacy' ? legacy.value : props.data, account, password.value, resolve)
    }
    progress.value = 'Comprobando el respaldo…'
    const source = await readBackup(archive, account, password.value)
    session()
    if (mode.value !== 'restore') {
      download(archive)
      message.value = 'Copia verificada. Comprueba que el archivo .discolp esté en tus descargas.'
    }
    if (mode.value !== 'export') {
      progress.value = 'Comparando datos y fotografías…'
      const preview = await planImport(props.data, source, resolve, syncEnabled)
      session()
      plan.value = preview
    }
    password.value = repeat.value = ''
  } catch (e) {
    error.value = e.code ? 'No se pudo obtener la colección completa. Revisa la conexión.' : e.message
  } finally {
    progress.value = ''
  }
}
async function apply() {
  if (!plan.value?.changed || progress.value || !confirmed.value) return
  error.value = message.value = ''
  progress.value = 'Guardando los elementos nuevos…'
  let committed = false
  try {
    session()
    const before = props.data
    const { saved } = await saveCollection(props.uid, plan.value.next, before)
    committed = true
    session()
    emit('saved', saved)
    progress.value = 'Verificando la colección guardada…'
    const actual = await verifyCollection(props.uid, saved)
    if (syncEnabled) await verifyImportedPhotos(storage, props.uid, before, actual)
    session()
    message.value = 'Importación verificada. El respaldo y los originales se conservan.'
    plan.value = undefined
    mode.value = 'export'
  } catch (e) {
    if (committed || ['cache', 'conflict'].includes(e.cause)) {
      error.value = 'Actualiza la vista y revisa de nuevo el respaldo antes de continuar.'
      plan.value = undefined
      emit('refresh')
    } else {
      error.value = 'No se pudo completar la importación. Conserva el archivo y vuelve a intentarlo.'
    }
  } finally {
    progress.value = ''
  }
}
</script>

<template>
  <button :disabled="disabled" @click="open">Respaldo y migración</button>
  <dialog ref="modal" aria-labelledby="backup-title" @keydown.stop @cancel.prevent="!progress && modal.close()" @close="reset">
    <h2 id="backup-title">Respaldo y migración</h2>
    <p>Incluye la historia, el año, los espacios, los equipos y sus fotografías. Los LP y el perfil se gestionan por separado.</p>
    <form v-if="!plan" @submit.prevent="prepare">
      <fieldset :disabled="!!progress">
        <label>Acción
          <select v-model="mode" @change="reset">
            <option value="export">Descargar respaldo de Mi colección</option>
            <option v-if="legacy" value="legacy">Respaldar y migrar los datos de este navegador</option>
            <option value="restore">Importar un respaldo de esta cuenta</option>
          </select>
        </label>
        <label v-if="mode === 'restore'">Archivo de respaldo
          <input type="file" accept=".discolp" required @change="file = $event.target.files[0]" />
        </label>
        <label>Contraseña del respaldo
          <input v-model="password" type="password" required minlength="10" autocomplete="off" />
        </label>
        <template v-if="mode !== 'restore'">
          <label>Repetir contraseña<input v-model="repeat" type="password" required minlength="10" autocomplete="new-password" /></label>
          <small>Usa al menos 10 caracteres. Guarda esta contraseña por separado. Sin ella no podrás abrir la copia.</small>
        </template>
        <button class="primary">{{ mode === 'restore' ? 'Revisar respaldo' : 'Descargar copia cifrada' }}</button>
      </fieldset>
    </form>
    <template v-else>
      <h3>Resumen de la importación</h3>
      <p>{{ plan.counts.rooms }} espacios nuevos · {{ plan.counts.devices }} equipos nuevos · {{ plan.counts.photos }} fotos · {{ plan.counts.fields }} campos por completar</p>
      <div v-if="plan.conflicts.length">
        <b>Se conservarán los datos actuales</b>
        <ul><li v-for="item in plan.conflicts" :key="item">{{ item }}</li></ul>
      </div>
      <p v-if="!plan.changed">No hay elementos nuevos para importar.</p>
      <template v-else>
        <label class="confirm"><input v-model="confirmed" type="checkbox" :disabled="!!progress" />
          Conservo una copia del respaldo y quiero añadir estos datos sin reemplazar los actuales.
        </label>
        <button class="primary" :disabled="!confirmed || !!progress" @click="apply">Confirmar importación</button>
      </template>
    </template>
    <p v-if="progress || message" role="status">{{ progress || message }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <footer><button :disabled="!!progress" @click="modal.close()">Cerrar</button></footer>
  </dialog>
</template>

<style scoped>
dialog { width: min(94vw, 510px); max-height: 90dvh; border: 1px solid var(--line); border-radius: 18px; background: var(--card); color: var(--paper, #0f172a); padding: 1.25rem; }
dialog::backdrop { background: #030d208c; }
h2 { margin: 0; font-size: 1.35rem; }
p,small,li { font-size: .9rem; line-height: 1.5; color: var(--quiet); }
fieldset { display: grid; gap: .85rem; padding: 0; min-width: 0; border: none; margin: 0; }
label { display: grid; gap: .3rem; font-size: .9rem; font-weight: 600; }
.confirm { display: flex; align-items: start; margin: 1rem 0; }
button,select,input { font: inherit; font-size: .9rem; padding: .55rem .75rem; border-radius: .65rem; color: inherit; background: var(--input-bg,white); border: 1px solid var(--line); min-width: 0; max-width: 100%; }
button { cursor: pointer; color: var(--accent); font-weight: 600; background: var(--card); }
button:hover { box-shadow: inset 0 0 0 1px currentColor; }
.primary { background: var(--action-bg,#0369a1); color: white; }
button:disabled { opacity: .55; cursor: default; }
footer { display: flex; justify-content: flex-end; margin-top: 1rem; }
[role=alert] { color: var(--danger,#b91c1c); }
[role=status] { color: var(--accent); }
</style>
