<script setup>
import { computed, ref, nextTick, onBeforeUnmount, watch } from 'vue'
import { functionsBase } from '@/services/firebase'
import CatalogControls from '@/components/CatalogControls.vue'
import { useCatalogQuery } from '@/composables/useCatalogQuery'
import { useLpStore } from '@/stores/lp'
import { completeResults } from '@/services/semanticResults'
import { locationCodeStyle } from '@/services/locationCodeStyle'
import { useAuthStore } from '@/stores/auth'
import { extractMetadataFromImages } from '@/services/vision'

const authStore = useAuthStore()

const query = ref('')
const uid = authStore.user?.uid
const lpStore = useLpStore()
const limit = ref(authStore.preferences.semanticLimit)
watch(() => authStore.preferences.semanticLimit, value => { limit.value = value })
const loading = ref(false)
const error = ref('')
const results = ref([])
const visibleResults = computed(() => authStore.preferences.showShared
  ? results.value : results.value.filter(row => !row.isShared))
const refinement = useCatalogQuery(visibleResults, { semantic: true })
const { filteredItems } = refinement
const answer = ref('')
const submitted = ref('')
const defaults = computed(() => JSON.stringify([refinement.defaults.value, authStore.preferences.semanticLimit]))
const previewSrc = ref('')
const previewAlt = ref('')

const recognitionFiles = ref([])
const recognitionImages = ref([])
const recognitionLoading = ref(false)
const recognitionError = ref('')
const recognitionCameraActive = ref(false)
const recognitionCameraError = ref('')
const recognitionVideo = ref(null)
const recognizedData = ref(null)
let recognitionStream = null

const STORAGE_KEY = 'semanticSearchViewState:v1'
const STORAGE_TTL_MS = 6 * 60 * 60 * 1000

const endpoint =
  import.meta.env.VITE_SEMANTIC_SEARCH_ANSWER_URL ||
  import.meta.env.VITE_SEMANTIC_SEARCH_URL ||
  functionsBase + '/semanticSearchAnswer'

const normalizeText = (value) =>
  (value || '')
    .toString()
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

const trackMatchesQuery = (track, result) => {
  const matchingTracks = Array.isArray(result?.matchingTracks) ? result.matchingTracks : []
  if (matchingTracks.length) {
    return matchingTracks.some((title) => normalizeText(title) === normalizeText(track?.title))
  }
  const queryText = normalizeText(submitted.value)
  if (!queryText) return false
  const haystack = `${track?.title || ''} ${track?.composer || ''}`.toLowerCase()
  return normalizeText(haystack).includes(queryText)
}

const formatScore = (value) => (typeof value === 'number' ? value.toFixed(3) : '—')

const resultThumbs = (item = {}) => {
  const urls = [
    item.coverFrontUrl,
    item.sideAUrl,
    item.sideBUrl,
    item.coverBackUrl,
    item.innerSleeveUrl,
  ].filter(Boolean)
  return Array.from(new Set(urls)).slice(0, 4)
}

const openPreview = (src, alt = 'Imagen del LP') => {
  previewSrc.value = src
  previewAlt.value = alt
}

const closePreview = () => {
  previewSrc.value = ''
  previewAlt.value = ''
}

const fileToDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })

const dataUrlToFile = (dataUrl, filename) => {
  const [meta, content] = (dataUrl || '').split(',')
  if (!meta || !content) return null
  const match = meta.match(/data:(.*?);base64/)
  if (!match) return null
  const mime = match[1]
  const binary = atob(content)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new File([bytes], filename || `imagen-${Date.now()}.jpg`, { type: mime })
}

const clearSearchState = () => {
  submitted.value = ''
  refinement.resetQuery()
  error.value = ''
  query.value = ''
  results.value = []
  answer.value = ''
  recognizedData.value = null
  recognitionFiles.value = []
  recognitionImages.value = []
  recognitionError.value = ''
  recognitionCameraError.value = ''
  try { sessionStorage.removeItem(STORAGE_KEY) } catch { /* Almacenamiento bloqueado */ }
}

const saveState = () => {
  if (!uid || uid !== authStore.user?.uid || !authStore.preferences.rememberSearch) return
  const payload = {
    uid, ts: Date.now(), defaults: defaults.value, refinement: refinement.snapshot(),
    query: submitted.value || query.value,
    limit: Number(limit.value) || 5,
    results: results.value,
    answer: answer.value,
    recognizedData: recognizedData.value
      ? {
          searchQuery: recognizedData.value.searchQuery || '',
          searchQueryFinal: recognizedData.value.searchQueryFinal || '',
          artist: recognizedData.value.artist || '',
          album: recognizedData.value.album || '',
          label: recognizedData.value.label || '',
        }
      : null,
    recognitionImages: recognitionImages.value,
  }
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // Una captura grande puede superar la cuota de la pestaña.
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ...payload, recognitionImages: [] }))
    } catch { /* Los resultados siguen disponibles en memoria. */ }
  }
}

const restoreState = () => {
  if (!uid || !authStore.preferences.rememberSearch) return
  try {
    const data = JSON.parse(sessionStorage.getItem(STORAGE_KEY))
    if (!data?.ts || uid !== data.uid || Date.now() - data.ts > STORAGE_TTL_MS) {
      sessionStorage.removeItem(STORAGE_KEY)
      return
    }
    if (data.query) submitted.value = query.value = data.query
    if (data.defaults === defaults.value) {
      if ([3, 5, 10].includes(data.limit)) limit.value = data.limit
      if (data.refinement) refinement.restore(data.refinement)
    }
    if (Array.isArray(data.results)) results.value = data.results
    if (data.answer) answer.value = data.answer
    if (data.recognizedData) recognizedData.value = data.recognizedData
    if (Array.isArray(data.recognitionImages)) {
      recognitionImages.value = data.recognitionImages
      recognitionFiles.value = data.recognitionImages
        .map((img) => dataUrlToFile(img?.dataUrl, img?.name))
        .filter(Boolean)
    }
  } catch { /* Una sesión ilegible se ignora. */ }
}

const runSearch = async (overrideQuery) => {
  if (loading.value || !uid || uid !== authStore.user?.uid) return []
  error.value = ''
  if (!endpoint) {
    error.value = 'Configura VITE_SEMANTIC_SEARCH_URL en tu .env'
    return []
  }
  const overrideText = typeof overrideQuery === 'string' ? overrideQuery : ''
  const searchText = (overrideText || query.value).toString().trim()
  if (!searchText) {
    error.value = 'Escribe una consulta.'
    return []
  }
  refinement.resetQuery()
  results.value = []
  answer.value = ''
  submitted.value = query.value = searchText
  try { sessionStorage.removeItem(STORAGE_KEY) } catch { /* Almacenamiento bloqueado */ }
  loading.value = true
  try {
    const body = {
      query: searchText,
      ownerUid: uid,
      limit: Number(limit.value) || 5,
    }
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) {
      const text = await res.text()
      throw new Error(text || `Error HTTP ${res.status}`)
    }
    const data = await res.json()
    if (uid !== authStore.user?.uid) return []
    const rows = Array.isArray(data) ? data : data.results || []
    const resolved = await completeResults(rows.slice(0, body.limit), {
      uid, catalog: lpStore.catalogUid === uid ? lpStore.catalog : [],
      fetchById: id => lpStore.fetchById(id), showShared: authStore.preferences.showShared,
    })
    if (uid !== authStore.user?.uid) return []
    answer.value = data.answer || (resolved.length ? '' : 'No se encontraron discos para esta consulta.')
    results.value = resolved
    saveState()
    return resolved
  } catch (err) {
    error.value = err.message || 'No se pudo ejecutar la búsqueda.'
    return []
  } finally {
    loading.value = false
  }
}

const stopRecognitionCamera = () => {
  recognitionCameraActive.value = false
  if (recognitionVideo.value) {
    recognitionVideo.value.pause()
    recognitionVideo.value.srcObject = null
  }
  if (recognitionStream) {
    recognitionStream.getTracks().forEach((t) => t.stop())
    recognitionStream = null
  }
}

const startRecognitionCamera = async () => {
  recognitionCameraError.value = ''
  stopRecognitionCamera()
  try {
    recognitionCameraActive.value = true
    await nextTick()
    recognitionStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
      audio: false,
    })
    if (!recognitionVideo.value) throw new Error('No se pudo iniciar cámara.')
    recognitionVideo.value.srcObject = recognitionStream
    await recognitionVideo.value.play()
  } catch (err) {
    recognitionCameraError.value = err.message || 'No se pudo acceder a la cámara.'
    stopRecognitionCamera()
  }
}

const captureRecognitionFrame = async () => {
  if (!recognitionVideo.value || !recognitionCameraActive.value) {
    recognitionCameraError.value = 'Activa la cámara antes de capturar.'
    return
  }
  if (recognitionFiles.value.length >= 3) {
    recognitionError.value = 'Máximo 3 imágenes por solicitud.'
    stopRecognitionCamera()
    return
  }
  const videoEl = recognitionVideo.value
  const canvas = document.createElement('canvas')
  const maxDim = 640
  const size = Math.min(videoEl.videoWidth, videoEl.videoHeight)
  const scale = Math.min(1, maxDim / size)
  const target = Math.round(size * scale)
  const cx = videoEl.videoWidth / 2
  const cy = videoEl.videoHeight / 2
  const half = target / 2 / scale
  const sx = Math.max(0, cx - half)
  const sy = Math.max(0, cy - half)
  canvas.width = target
  canvas.height = target
  const ctx = canvas.getContext('2d')
  ctx.drawImage(videoEl, sx, sy, half * 2, half * 2, 0, 0, target, target)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.5))
  if (blob) {
    const file = new File([blob], `recog-${Date.now()}.jpg`, { type: 'image/jpeg' })
    recognitionFiles.value = [...recognitionFiles.value, file]
    const dataUrl = await fileToDataUrl(file)
    recognitionImages.value = [...recognitionImages.value, { name: file.name, dataUrl }]
    recognitionError.value = ''
    saveState()
  }
  stopRecognitionCamera()
}

const cleanSuggestedQuery = (value) => {
  if (!value) return ''
  return value
    .toString()
    .replace(/sello\s+desconocido/gi, '')
    .replace(/label\s+desconocido/gi, '')
    .replace(/,\s*,/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .replace(/,\s*$/g, '')
    .trim()
}

const buildFallbackQuery = (data = {}) => {
  const parts = [
    data.artist,
    data.album,
    data.label,
    data.catalogNumber,
    data.year,
    data.country,
  ].filter(Boolean)
  const tracks = Array.isArray(data.tracks)
    ? data.tracks.map((t) => t?.title).filter(Boolean).slice(0, 3)
    : []
  if (tracks.length) parts.push(tracks.join(', '))
  return parts.join(' ')
}

const runRecognitionSearch = async () => {
  if (!recognitionFiles.value.length) {
    recognitionError.value = 'Captura una imagen antes de buscar.'
    return
  }
  recognitionLoading.value = true
  recognitionError.value = ''
  try {
    if (recognitionFiles.value.length > 3) {
      recognitionError.value = 'Máximo 3 imágenes por solicitud.'
      return
    }
    const data = await extractMetadataFromImages(recognitionFiles.value)
    const rawSuggested = (data.searchQuery || '').trim()
    const cleanedSuggested = cleanSuggestedQuery(rawSuggested)
    const fallbackQuery = buildFallbackQuery(data)
    const primaryQuery = cleanedSuggested || fallbackQuery
    recognizedData.value = {
      searchQuery: rawSuggested,
      searchQueryFinal: primaryQuery,
      artist: data.artist || '',
      album: data.album || '',
      label: data.label || '',
    }
    const suggested = primaryQuery
    if (!suggested) {
      recognitionError.value = 'No se pudo construir una consulta con la información detectada.'
      return
    }
    const primaryResults = await runSearch(suggested)
    if (!primaryResults.length && fallbackQuery && fallbackQuery !== suggested) {
      recognizedData.value.searchQueryFinal = fallbackQuery
      await runSearch(fallbackQuery)
    }
  } catch (err) {
    recognitionError.value = err.message || 'No se pudo procesar las imágenes.'
  } finally {
    recognitionLoading.value = false
  }
}

const clearRecognition = () => {
  recognitionFiles.value = []
  recognitionImages.value = []
  recognizedData.value = null
  recognitionError.value = ''
  recognitionCameraError.value = ''
  saveState()
}

function rememberResults() {
  if (results.value.length || answer.value) saveState()
}
window.addEventListener('pagehide', rememberResults)
onBeforeUnmount(() => {
  window.removeEventListener('pagehide', rememberResults)
  rememberResults()
  stopRecognitionCamera()
})

restoreState()
</script>

<template>
  <main class="page">
    <header class="page__header">
      <div>
        <h1>Encuentra LPs por significado</h1>
        <p class="muted">
          Consulta ejemplos: “LPs con Beethoven”, “Discos colombianos de 1974”, “LPs del sello Reader’s Digest”.
        </p>
      </div>
    </header>

    <section class="card">
      <p class="eyebrow">Buscar con imágenes</p>
      <p class="muted small">Toma fotos de carátula/label y la IA construirá una consulta para buscar.</p>
      <div class="controls">
        <button type="button" class="ghost" :disabled="recognitionCameraActive" @click="startRecognitionCamera">
          {{ recognitionCameraActive ? 'Cámara activa' : 'Usar cámara' }}
        </button>
        <button
          type="button"
          :disabled="loading || recognitionLoading || !recognitionFiles.length"
          @click="runRecognitionSearch"
        >
          {{ recognitionLoading ? 'Leyendo...' : 'Detectar y buscar' }}
        </button>
        <button type="button" class="ghost danger" @click="clearRecognition" :disabled="!recognitionFiles.length">
          Limpiar
        </button>
      </div>
      <p v-if="recognitionCameraError" class="alert error">{{ recognitionCameraError }}</p>
      <div v-if="recognitionCameraActive" class="cam-preview">
        <video ref="recognitionVideo" class="cam-video" autoplay muted playsinline />
        <div class="cam-actions">
          <button type="button" class="ghost" @click="captureRecognitionFrame">Capturar</button>
          <button type="button" class="ghost danger" @click="stopRecognitionCamera">Cerrar cámara</button>
        </div>
      </div>
      <p v-if="recognitionError" class="alert error">{{ recognitionError }}</p>
      <div v-if="recognitionImages.length" class="filelist">
        <p class="eyebrow">Imágenes capturadas ({{ recognitionImages.length }})</p>
        <div class="thumb-grid">
          <img v-for="img in recognitionImages" :key="img.name" :src="img.dataUrl" :alt="img.name" class="thumb" />
        </div>
      </div>
      <div v-if="recognizedData" class="recognized-preview">
        <p class="eyebrow">Consulta sugerida</p>
        <p>{{ recognizedData.searchQueryFinal || recognizedData.searchQuery || query }}</p>
        <p class="muted small">
          {{ recognizedData.artist || 'Artista' }} · {{ recognizedData.album || 'Álbum' }} ·
          {{ recognizedData.label || '—' }}
        </p>
      </div>
    </section>

    <section class="card">
      <form class="controls" @submit.prevent="runSearch()">
        <input v-model="query" aria-label="Consulta semántica" :disabled="loading" type="search" placeholder="Ej: LPs con Beethoven" />
        <select v-model="limit" aria-label="Máximo de resultados" :disabled="loading">
          <option :value="3">3</option>
          <option :value="5">5</option>
          <option :value="10">10</option>
        </select>
        <button type="submit" :disabled="loading || recognitionLoading">
          {{ loading ? 'Buscando...' : 'Buscar' }}
        </button>
        <button type="button" class="ghost danger" @click="clearSearchState" :disabled="!results.length && !answer">
          Limpiar
        </button>
      </form>
      <p v-if="error" class="alert error">{{ error }}</p>
    </section>

    <section v-if="answer && visibleResults.length === results.length" class="card answer">
      <p class="eyebrow">Respuesta a la consulta original</p>
      <p>{{ answer }}</p>
    </section>

    <section v-if="visibleResults.length" class="results" aria-label="Resultados de la búsqueda">
      <div class="card refine">
        <h2>Filtrar resultados</h2>
        <CatalogControls :query="refinement">
          <template #count>
            <span role="status">{{ filteredItems.length }} de {{ visibleResults.length }} {{ visibleResults.length === 1 ? 'resultado' : 'resultados' }}</span>
          </template>
          <button type="button" class="ghost" @click="refinement.resetQuery()">Restablecer</button>
        </CatalogControls>
        <p v-if="!filteredItems.length" class="muted">Ningún resultado coincide con estos filtros.</p>
      </div>
      <article v-for="r in filteredItems" :key="r.lpId || r.id" class="card">
        <div v-if="resultThumbs(r).length" class="result-thumbs">
          <button
            v-for="src in resultThumbs(r)"
            :key="src"
            type="button"
            class="thumb-button"
            @click="openPreview(src, `${r.artist || 'Artista'} — ${r.album || 'LP'}`)"
          >
            <img :src="src" :alt="`Miniatura ${r.album || 'LP'}`" class="result-thumb" />
          </button>
        </div>
        <p class="eyebrow">
          {{ r.label || '—' }} · {{ r.catalogNumber || 'Sin catálogo' }}
          <span class="score">Score: {{ formatScore(r.score) }}</span>
        </p>
        <h2>{{ r.album || 'Álbum sin título' }}</h2>
        <p class="muted">{{ r.artist || 'Artista' }} · {{ r.country || 'País' }} · {{ r.year || '—' }}</p>
        <p class="muted small">
          <span v-if="r.locationCode" class="code" :style="locationCodeStyle(r.locationColor)">{{ r.locationCode }}</span>
          <span v-if="r.isShared">Compartido · </span>LP ID: {{ r.lpId || r.id || '—' }}
        </p>
        <div v-if="Array.isArray(r.tracks) && r.tracks.length" class="tracks">
          <details>
            <summary>Ver tracks ({{ r.tracks.length }})</summary>
            <ol>
              <li
                v-for="t in r.tracks"
                :key="`${t.side}-${t.number}-${t.title}`"
                :class="{ 'track-match': trackMatchesQuery(t, r) }"
              >
                <strong>{{ t.side }}</strong> #{{ t.number }} — {{ t.title }}
                <span class="muted">{{ t.composer }}</span>
                <span v-if="trackMatchesQuery(t, r)" class="match-pill">Coincide</span>
              </li>
            </ol>
          </details>
        </div>
      </article>
    </section>
    <p v-else-if="results.length" role="status">Los resultados compartidos están ocultos en Preferencias.</p>

    <div v-else-if="!loading" class="empty">Sin resultados aún.</div>

    <div v-if="previewSrc" class="modal-backdrop" @click.self="closePreview">
      <div class="modal">
        <div class="modal__header">
          <h3>{{ previewAlt }}</h3>
          <button type="button" class="ghost danger" @click="closePreview">Cerrar</button>
        </div>
        <div class="modal__body">
          <img :src="previewSrc" :alt="previewAlt" class="modal-image" />
        </div>
      </div>
    </div>
  </main>
</template>

<style scoped>
.page {
  max-width: 1080px;
  margin: 0 auto;
  padding: var(--heading-space) 1.5rem 3rem;
}
header.page__header {
  margin-bottom: 1rem;
}
.eyebrow {
  letter-spacing: 0.04em;
  text-transform: uppercase;
  font-size: 0.8rem;
  color: var(--muted, #6b7280);
  margin: 0 0 0.25rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.score {
  font-size: 0.75rem;
  text-transform: none;
  letter-spacing: 0;
  color: var(--paper, #111827);
  background: var(--tint, #e0f2fe);
  border: 1px solid var(--blue-border, #bae6fd);
  border-radius: 999px;
  padding: 0.15rem 0.5rem;
}
.muted {
  color: var(--muted, #6b7280);
}
.card {
  background: var(--panel-bg, #ffffff);
  border: 1px solid var(--panel-border, #e5e7eb);
  border-radius: 14px;
  padding: 1rem;
  box-shadow: 0 10px 25px rgba(15, 23, 42, 0.07);
}
.controls {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  align-items: center;
}
input[type='search'] {
  flex: 1;
  min-width: min(220px, 100%);
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--input-border, #d1d5db);
  border-radius: 10px;
}
select {
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--input-border, #d1d5db);
  border-radius: 10px;
}
button {
  border: 1px solid #0ea5e9;
  background: var(--action-bg, #0ea5e9);
  color: #fff;
  border-radius: 10px;
  padding: 0.65rem 1rem;
  font-weight: 600;
  cursor: pointer;
}
.ghost {
  background: transparent;
  color: var(--brass, #0ea5e9);
  border: 1px solid var(--blue-border, #cfeefd);
}
.ghost.danger {
  border-color: var(--danger-border, #fecdd3);
  color: var(--danger, #b91c1c);
  background: var(--danger-bg, #fff5f5);
}
.refine h2 { font-size: 1.1rem; margin: 0 0 .6rem; }
.refine .muted { margin: .65rem 0 0; }
.code { padding: .15rem .45rem; border-radius: .4rem; margin-right: .4rem; }
.results > .card { min-width: 0; overflow-wrap: anywhere; }
.results {
  grid-template-columns: minmax(0, 1fr);
  display: grid;
  gap: 0.75rem;
  margin-top: 1rem;
}
.result-thumbs {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-bottom: 0.6rem;
}
.thumb-button {
  border: none;
  padding: 0;
  background: transparent;
  cursor: pointer;
}
.result-thumb {
  width: 88px;
  height: 88px;
  object-fit: cover;
  border-radius: 10px;
  border: 1px solid var(--panel-border, #e5e7eb);
  background: var(--panel-bg, #fff);
}
.answer {
  margin-top: 1rem;
}
.filelist {
  margin-top: 0.6rem;
  padding: 0.5rem 0.75rem;
  border: 1px dashed var(--input-border, #cbd5e1);
  border-radius: 10px;
  background: var(--subtle-bg, #f8fafc);
}
.thumb-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, 120px);
  gap: 0.5rem;
  margin-top: 0.5rem;
  justify-content: start;
}
.thumb {
  width: 120px;
  height: 120px;
  object-fit: cover;
  border-radius: 10px;
  border: 1px solid var(--panel-border, #e5e7eb);
  background: var(--panel-bg, #fff);
}
.recognized-preview {
  margin-top: 0.75rem;
  border: 1px solid var(--panel-border, #e5e7eb);
  border-radius: 12px;
  padding: 0.75rem 1rem;
  background: var(--panel-bg, #fff);
}
.cam-preview {
  margin-top: 0.75rem;
  border: 1px solid var(--blue-border, #dbeafe);
  border-radius: 12px;
  padding: 0.75rem;
  background: var(--panel-bg, #fff);
}
.cam-video {
  width: 100%;
  max-width: 420px;
  border-radius: 12px;
  border: 1px solid var(--input-border, #cbd5e1);
}
.cam-actions {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.5rem;
  flex-wrap: wrap;
}
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.5);
  display: grid;
  place-items: center;
  z-index: 50;
  padding: 1rem;
}
.modal {
  background: var(--panel-bg, #fff);
  border-radius: 16px;
  padding: 1rem;
  max-width: 720px;
  width: 100%;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 20px 60px rgba(15, 23, 42, 0.25);
}
.modal__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
}
.modal__body {
  margin-top: 0.75rem;
  overflow: auto;
}
.modal-image {
  width: 100%;
  max-height: 75vh;
  object-fit: contain;
  border-radius: 12px;
  border: 1px solid var(--panel-border, #e5e7eb);
  background: var(--subtle-bg, #f8fafc);
}
.tracks details {
  margin-top: 0.5rem;
}
.track-match {
  background: var(--highlight-bg, #fef9c3);
  border-radius: 8px;
  padding: 0.25rem 0.5rem;
}
.match-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  margin-left: 0.4rem;
  font-size: 0.75rem;
  padding: 0.1rem 0.4rem;
  background: #22c55e;
  color: #fff;
  border-radius: 999px;
}
.alert.error {
  background: var(--danger-bg, #fef2f2);
  border: 1px solid var(--danger-border, #fecdd3);
  color: var(--danger, #b91c1c);
  padding: 0.75rem;
  border-radius: 10px;
}
.empty {
  text-align: center;
  color: var(--muted, #6b7280);
  padding: 1rem 0;
}
</style>
