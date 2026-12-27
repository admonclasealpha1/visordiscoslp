<script setup>
import { computed, onMounted, ref } from 'vue'
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { auth, db } from '@/services/firebase'

import { useAuthStore } from '@/stores/auth'

const session = useAuthStore()
const props = defineProps({ user: { type: Object, required: true } })
const emit = defineEmits(['close'])
const dialog = ref(null)
const loading = ref(true)
const saving = ref(false)
const error = ref('')
const success = ref(false)
const original = ref(null)
const draft = ref({})
const uid = props.user.uid
const fields = [
  { key: 'firstName', label: 'Nombre', autocomplete: 'given-name' },
  { key: 'lastName', label: 'Apellidos', autocomplete: 'family-name' },
  { key: 'collectionName', label: 'Nombre de la colección personal', autocomplete: 'off' },
  { key: 'country', label: 'País', autocomplete: 'country-name' },
  { key: 'city', label: 'Ciudad', autocomplete: 'address-level2' },
]

const registered = computed(() => {
  const date = new Date(props.user.metadata?.creationTime || '')
  return Number.isNaN(date.getTime()) ? 'No disponible' : date.toLocaleDateString('es-CO', { dateStyle: 'long' })
})
const changes = computed(() => {
  const result = {}
  if (!original.value) return result
  for (const { key } of fields) {
    const value = draft.value[key].trim()
    if (value !== original.value[key]) result[key] = value
  }
  return result
})
const dirty = computed(() => Object.keys(changes.value).length > 0)

function profileRef() {
  if (!uid || auth.currentUser?.uid !== uid) throw new Error('Sesión inválida')
  return doc(db, 'users', uid)
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const snapshot = await getDoc(profileRef())
    const profile = snapshot.data()?.profile
    const values = {}
    for (const { key } of fields) {
      values[key] = typeof profile?.[key] === 'string' ? profile[key].trim() : ''
    }
    draft.value = { ...values }
    original.value = values
  } catch {
    error.value = 'No se pudo cargar tu perfil. Comprueba tu conexión e inténtalo de nuevo.'
  } finally {
    loading.value = false
  }
}

async function save() {
  if (!dirty.value || saving.value) return
  error.value = ''
  success.value = false
  saving.value = true
  try {
    const patch = changes.value
    await setDoc(profileRef(), { profile: patch, updatedAt: serverTimestamp() }, { merge: true })
    original.value = { ...original.value, ...patch }
    if (session.user?.uid === uid) session.profile = { ...original.value }
    draft.value = { ...original.value }
    success.value = true
  } catch {
    error.value = 'No se pudieron guardar los cambios. Inténtalo de nuevo.'
  } finally {
    saving.value = false
  }
}

function close() {
  if (saving.value) return
  if (dirty.value && !window.confirm('¿Descartar los cambios sin guardar?')) return
  dialog.value.close()
}

onMounted(() => {
  dialog.value.showModal()
  load()
})
</script>

<template>
  <dialog ref="dialog" aria-labelledby="profile-title" @keydown.stop @cancel.prevent="close" @close="emit('close')">
    <header>
      <h2 id="profile-title" tabindex="-1" autofocus>Mi perfil</h2>
      <button type="button" class="close-profile" aria-label="Cerrar perfil" :disabled="saving" @click="close">×</button>
    </header>
    <dl>
      <div><dt>Correo electrónico</dt><dd>{{ user.email || 'No disponible' }}</dd></div>
      <div><dt>Fecha de registro</dt><dd>{{ registered }}</dd></div>
    </dl>
    <p v-if="loading" role="status">Cargando perfil…</p>
    <form v-else-if="original" @submit.prevent="save" @input="success = false; error = ''">
      <p>Todos los campos son opcionales.</p>
      <div class="fields">
        <label v-for="field in fields" :key="field.key" :class="{ wide: field.key === 'collectionName' }">
          {{ field.label }}
          <input v-model="draft[field.key]" :name="field.key" :autocomplete="field.autocomplete"
            type="text" maxlength="120" :disabled="saving" />
        </label>
      </div>
      <p v-if="success" class="success" role="status">Perfil actualizado.</p>
      <footer>
        <button type="button" :disabled="saving" @click="close">{{ dirty ? 'Cancelar' : 'Cerrar' }}</button>
        <button class="save" type="submit" :disabled="!dirty || saving">
          {{ saving ? 'Guardando…' : 'Guardar cambios' }}
        </button>
      </footer>
    </form>
    <p v-if="error" role="alert">{{ error }}</p>
    <button v-if="!loading && !original" type="button" @click="load">Reintentar</button>
  </dialog>
</template>

<style scoped>
dialog {
  width: min(560px, 100vw - 2rem);
  max-width: none;
  max-height: calc(100dvh - 2rem);
  margin: auto;
  padding: clamp(1rem, 4vw, 1.5rem);
  border: 1px solid var(--panel-border, #dbe3ee);
  border-radius: 18px;
  color: var(--paper, #0f172a);
  background: var(--panel-bg, white);
  box-shadow: 0 20px 60px #02061740;
  overscroll-behavior: contain;
}
dialog::backdrop { background: #0f172a80; backdrop-filter: blur(3px); }
header, footer { display: flex; align-items: center; gap: .65rem; }
header { justify-content: space-between; }
h2 { font-size: 1.45rem; font-weight: 700; margin: 0; outline: none; }
dl, .fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
dl {
  margin: .85rem 0 1rem;
  padding: .85rem 1rem;
  border-radius: 12px;
  background: var(--tint, #f0f9ff);
}
dt, label { font-size: .9rem; font-weight: 600; }
dt { color: var(--brass, #0369a1); }
dd { margin: .15rem 0 0; font-size: .94rem; overflow-wrap: anywhere; }
p { margin: 0 0 .85rem; color: var(--muted, #526479); font-size: .9rem; }
.wide { grid-column: 1 / -1; }
input, button { border: 1px solid var(--input-border, #cbd5e1); border-radius: 10px; }
input {
  width: 100%;
  display: block;
  margin-top: .25rem;
  padding: .55rem .7rem;
  font-weight: 400;
  font-family: inherit;
  font-size: 1rem;
  line-height: 1.5;
  color: inherit;
  background: var(--input-bg, white);
}
button {
  min-height: 42px;
  padding: .55rem .9rem;
  color: var(--brass, #0369a1);
  background: transparent;
  font-family: inherit;
  font-weight: 600;
  font-size: .9rem;
  cursor: pointer;
}
.close-profile { border: 0; font-size: 1.6rem; width: 42px; padding: 0; }
button:enabled:hover { background: var(--tint, #f0f9ff); }
.save { color: white; border-color: transparent; background: var(--action-bg, #0369a1); }
.save:enabled:hover { background: var(--action-hover, #075985); }
button:disabled { opacity: .55; cursor: default; }
input:focus, button:focus-visible { outline: 2px solid var(--brass, #0369a1); outline-offset: 2px; }
footer { justify-content: flex-end; flex-wrap: wrap; margin-top: 1.25rem; }
.success, [role="alert"] { margin: .75rem 0; color: var(--success, #166534); }
[role="alert"] { color: var(--danger, #b91c1c); }
@media (max-width: 520px) {
  dl, .fields { grid-template-columns: minmax(0, 1fr); gap: .6rem; }
  footer button { flex: 1 0 auto; padding-inline: .5rem; }
}
</style>
