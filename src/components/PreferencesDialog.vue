<script setup>
import { computed, onMounted, ref } from 'vue'
import { searchFields } from '@/services/catalogSearch'
import { useAuthStore } from '@/stores/auth'
import { startPages, catalogViews, listSortFields, pageSizes, themes } from '@/services/preferences'

const props = defineProps({ uid: { type: String, required: true } })
const emit = defineEmits(['close'])
const session = useAuthStore()
const dialog = ref(null)
const draft = ref(null)
const saving = ref(false)
const error = ref('')
const success = ref(false)
const dirty = computed(() => draft.value && Object.keys(draft.value).some(
  key => draft.value[key] !== session.preferences[key]
))

async function load() {
  error.value = ''
  try {
    await session.loadPreferences()
    if (session.preferencesUid === props.uid) draft.value = { ...session.preferences }
  } catch {
    error.value = 'No se pudieron cargar las preferencias.'
  }
}

async function save() {
  if (!dirty.value || saving.value) return
  saving.value = true
  success.value = false
  error.value = ''
  try {
    await session.savePreferences(props.uid, draft.value)
    success.value = true
  } catch {
    error.value = 'No se guardaron los cambios. Comprueba la conexión e inténtalo de nuevo.'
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
  <dialog ref="dialog" aria-labelledby="preferences-title" @keydown.stop @cancel.prevent="close" @close="emit('close')">
    <header>
      <h2 id="preferences-title" tabindex="-1" autofocus>Preferencias</h2>
      <button type="button" class="close" aria-label="Cerrar preferencias" :disabled="saving" @click="close">×</button>
    </header>
    <form v-if="draft" @submit.prevent="save" @change="success = false; error = ''">
      <fieldset :disabled="saving">
        <legend>Inicio y apariencia</legend>
        <label>Al abrir DiscoLP
          <select v-model="draft.startPage" name="startPage">
            <option v-for="(label, key) in startPages" :key="key" :value="key">{{ label }}</option>
          </select>
        </label>
        <label>Tema
          <select v-model="draft.theme" name="theme">
            <option v-for="(label, key) in themes" :key="key" :value="key">{{ label }}</option>
          </select>
        </label>
      </fieldset>
      <fieldset :disabled="saving">
        <legend>LPs disponibles</legend>
        <label>Vista predeterminada
          <select v-model="draft.view" name="view">
            <option v-for="(label, key) in catalogViews" :key="key" :value="key">{{ label }}</option>
          </select>
        </label>
        <label>Discos por página
          <select v-model="draft.pageSize" name="pageSize">
            <option v-for="size in pageSizes" :key="size" :value="size">{{ size }}</option>
          </select>
        </label>
      </fieldset>
      <fieldset :disabled="saving">
        <legend>Búsqueda y orden</legend>
        <label class="wide">Buscar por defecto en
          <select v-model="draft.searchField" name="searchField">
            <option v-for="(label, key) in searchFields" :key="key" :value="key">{{ label }}</option>
          </select>
        </label>
        <label>Ordenar por
          <select v-model="draft.sortBy" name="sortBy">
            <option v-for="(label, key) in listSortFields" :key="key" :value="key">{{ label }}</option>
          </select>
        </label>
        <label>Dirección
          <select v-model="draft.descending" name="descending">
            <option :value="false">Ascendente</option>
            <option :value="true">Descendente</option>
          </select>
        </label>
        <label class="wide shared">
          <input v-model="draft.rememberSearch" type="checkbox" name="rememberSearch" />
          Recordar búsquedas, filtros y orden en esta pestaña
        </label>
        <small class="wide">Cada vista conserva su última selección hasta 6 horas. El texto de búsqueda y los filtros no se sincronizan con otros dispositivos.</small>
        <label class="wide shared">
          <input v-model="draft.showShared" type="checkbox" name="showShared" />
          Mostrar discos compartidos conmigo
        </label>
        <small class="wide">Se aplica a LPs, Estantería 3D, Mi colección y los resultados de búsqueda.</small>
      </fieldset>
      <fieldset :disabled="saving">
        <legend>Búsqueda semántica</legend>
        <label>Orden inicial
          <select v-model="draft.semanticOrder" name="semanticOrder">
            <option value="relevance">Relevancia</option>
            <option value="catalog">El del catálogo</option>
          </select>
        </label>
        <label>Máximo de resultados
          <select v-model="draft.semanticLimit" name="semanticLimit">
            <option v-for="n in [3, 5, 10]" :key="n" :value="n">{{ n }}</option>
          </select>
        </label>
      </fieldset>
      <p v-if="success" role="status">Preferencias guardadas. La vista inicial se aplicará al volver a abrir DiscoLP.</p>
      <footer>
        <button type="button" :disabled="saving" @click="close">{{ dirty ? 'Cancelar' : 'Cerrar' }}</button>
        <button type="submit" :disabled="!dirty || saving">{{ saving ? 'Guardando…' : 'Guardar cambios' }}</button>
      </footer>
    </form>
    <p v-else-if="!error" role="status">Cargando preferencias…</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <button v-if="error && !draft" type="button" @click="load">Reintentar</button>
  </dialog>
</template>

<style scoped>
dialog {
  width: min(540px, 100vw - 2rem);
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
header, footer { display: flex; align-items: center; gap: .6rem; }
header { justify-content: space-between; }
h2 { font-size: 1.45rem; font-weight: 700; margin: 0; outline: none; }
fieldset {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: .6rem 1rem;
  margin: 1rem 0 0;
  padding: 0;
  min-width: 0;
  border: none;
}
legend { float: none; padding: 0; margin-bottom: .45rem; font-size: 1rem; font-weight: 650; color: var(--brass, #0369a1); }
label { font-size: .9rem; font-weight: 600; min-width: 0; }
.wide { grid-column: 1/-1; }
.shared { display: flex; align-items: center; gap: .55rem; cursor: pointer; margin-top: .25rem; }
.shared input { width: 18px; height: 18px; margin: 0; flex: none; accent-color: var(--action-bg, #0369a1); }
small { color: var(--muted, #526479); line-height: 1.45; }
button, select { border-radius: 10px; border: 1px solid var(--input-border, #cbd5e1); cursor: pointer; font: inherit; }
select { display: block; margin-top: .25rem; width: 100%; padding: .6rem; min-height: 42px; color: inherit; background: var(--input-bg, white); font-weight: 400; }
button { min-height: 42px; padding: .5rem .85rem; color: var(--brass, #0369a1); background: transparent; font-size: .9rem; font-weight: 600; }
button:enabled:hover { background: var(--tint, #f0f9ff); }
button[type="submit"] { color: white; border-color: transparent; background: var(--action-bg, #0369a1); }
button[type="submit"]:enabled:hover { background: var(--action-hover, #075985); }
.close { border: 0; font-size: 1.6rem; padding: 0; width: 42px; }
button:disabled { opacity: .55; cursor: default; }
:focus-visible:not(h2) { outline: 2px solid var(--brass, #0369a1); outline-offset: 2px; }
p { margin: .7rem 0; font-size: .9rem; color: var(--success, #166534); }
[role="alert"] { color: var(--danger, #b91c1c); }
footer { justify-content: flex-end; margin-top: 1rem; padding-top: 1rem; border-top: 1px solid var(--panel-border, #dbe3ee); flex-wrap: wrap; }
@media (max-width: 470px) {
  fieldset { grid-template-columns: minmax(0, 1fr); }
  select { font-size: 1rem; }
  footer button { flex: 1 0 auto; padding-inline: .55rem; }
}
</style>
