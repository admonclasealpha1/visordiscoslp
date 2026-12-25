<script setup>
import { ref, nextTick, onBeforeUnmount, onMounted, computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useLpStore } from '@/stores/lp'
import { extractMetadataFromImages, buildFingerprint } from '@/services/vision'

const lpStore = useLpStore()
const { items } = storeToRefs(lpStore)

const recognitionFiles = ref([])
const recognitionLoading = ref(false)
const recognitionError = ref('')
const recognizedData = ref(null)
const duplicateMatches = ref([])
const trackMatches = ref([])
const recognitionCameraActive = ref(false)
const recognitionCameraError = ref('')
const recognitionVideo = ref(null)
let recognitionStream = null

onMounted(() => {
  lpStore.fetchAll()
})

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
  const videoEl = recognitionVideo.value
  const canvas = document.createElement('canvas')
  const maxDim = 1280
  const scale = Math.min(1, maxDim / Math.max(videoEl.videoWidth, videoEl.videoHeight))
  canvas.width = Math.round(videoEl.videoWidth * scale)
  canvas.height = Math.round(videoEl.videoHeight * scale)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.7))
  if (blob) {
    const file = new File([blob], `recog-${Date.now()}.jpg`, { type: 'image/jpeg' })
    if (recognitionFiles.value.length >= 3) {
      recognitionError.value = 'Máximo 3 imágenes por solicitud.'
    } else {
      recognitionFiles.value = [...recognitionFiles.value, file]
      recognitionError.value = ''
    }
  }
  stopRecognitionCamera()
}

onBeforeUnmount(() => {
  stopRecognitionCamera()
})

const normalize = (value) =>
  (value || '')
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

const recognitionAnswer = computed(() => {
  const data = recognizedData.value
  if (!data) return ''
  const parts = []
  if (data.album || data.artist) {
    parts.push(`Detecté ${data.album || 'un LP'} de ${data.artist || 'artista desconocido'}.`)
  }
  const details = []
  if (data.year) details.push(`año ${data.year}`)
  if (data.label) details.push(`sello ${data.label}`)
  if (data.catalogNumber) details.push(`catálogo ${data.catalogNumber}`)
  if (details.length) {
    parts.push(`Detalles: ${details.join(' · ')}.`)
  }
  const trackCount = Array.isArray(data.tracks) ? data.tracks.length : 0
  if (trackCount) {
    const bySide = data.tracks.reduce(
      (acc, track) => {
        const side = (track?.side || '').toString().toUpperCase()
        if (side.startsWith('A')) acc.a += 1
        if (side.startsWith('B')) acc.b += 1
        return acc
      },
      { a: 0, b: 0 }
    )
    const sideInfo =
      bySide.a || bySide.b
        ? ` (A: ${bySide.a || 0}, B: ${bySide.b || 0})`
        : ''
    parts.push(`Tracks detectados: ${trackCount}${sideInfo}.`)
  }
  if (data.suggestedShelfCode) {
    parts.push(`Código físico sugerido: ${data.suggestedShelfCode}.`)
  }
  if (data.notes) {
    parts.push(`Notas: ${data.notes}.`)
  }
  return parts.join(' ')
})

const trackMatchesLookup = computed(() => {
  const set = new Set()
  trackMatches.value.forEach((match) => {
    const title = normalize(match?.input?.title)
    if (title) set.add(title)
  })
  return set
})

const trackMatchesQuery = (track) => {
  const title = normalize(track?.title)
  if (!title) return false
  return trackMatchesLookup.value.has(title)
}

const computeTrackMatches = (tracks = []) => {
  if (!Array.isArray(tracks) || !tracks.length) return []
  const libraryTracks =
    (items.value || []).flatMap((lp) =>
      (lp.tracks || []).map((t) => ({
        lpId: lp.id,
        lpAlbum: lp.album,
        lpArtist: lp.artist,
        track: t,
      }))
    ) || []

  return tracks
    .map((t) => {
      const keyTitle = normalize(t.title)
      if (!keyTitle) return null
      const keyComposer = normalize(t.composer)
      const hits = libraryTracks.filter((lt) => {
        const ltTitle = normalize(lt.track.title)
        const ltComposer = normalize(lt.track.composer)
        const titleMatch = ltTitle === keyTitle
        const composerMatch = !keyComposer || keyComposer === ltComposer || !ltComposer
        return titleMatch && composerMatch
      })
      if (!hits.length) return null
      return { input: t, hits }
    })
    .filter(Boolean)
}

const runRecognition = async () => {
  if (!recognitionFiles.value.length) {
    recognitionError.value = 'Adjunta al menos una imagen.'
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
    recognizedData.value = data
    const fp = data.fingerprint || buildFingerprint(data)
    duplicateMatches.value = fp ? await lpStore.findDuplicates(fp) : []
    trackMatches.value = computeTrackMatches(data.tracks || [])
  } catch (err) {
    recognitionError.value = err.message || 'No se pudo procesar las imágenes.'
  } finally {
    recognitionLoading.value = false
  }
}
</script>

<template>
  <main class="page">
    <header class="page__header">
      <div>
        <p class="eyebrow">Reconocimiento asistido</p>
        <h1>Buscar un LP con IA</h1>
        <p class="muted">Sube fotos de carátula y label; la IA extrae metadatos y busca coincidencias.</p>
      </div>
    </header>

    <section class="card">
      <div class="controls">
        <button type="button" class="ghost" :disabled="recognitionCameraActive" @click="startRecognitionCamera">
          {{ recognitionCameraActive ? 'Cámara activa' : 'Usar cámara' }}
        </button>
        <button type="button" :disabled="recognitionLoading || !recognitionFiles.length" @click="runRecognition">
          {{ recognitionLoading ? 'Leyendo...' : 'Leer con IA' }}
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
      <div v-if="recognitionFiles.length" class="filelist">
        <p class="eyebrow">Imágenes seleccionadas ({{ recognitionFiles.length }})</p>
        <ul>
          <li v-for="file in recognitionFiles" :key="file.name">{{ file.name }}</li>
        </ul>
      </div>
    </section>

    <section v-if="recognitionAnswer" class="card answer">
      <p class="eyebrow">Respuesta</p>
      <p>{{ recognitionAnswer }}</p>
    </section>

    <section v-if="recognizedData" class="results">
      <article class="card">
        <p class="eyebrow">
          {{ recognizedData.label || '—' }} · {{ recognizedData.catalogNumber || 'Sin catálogo' }}
        </p>
        <h2>{{ recognizedData.album || 'Álbum sin título' }}</h2>
        <p class="muted">
          {{ recognizedData.artist || 'Artista' }} · {{ recognizedData.country || 'País' }} ·
          {{ recognizedData.year || '—' }}
        </p>
        <p class="muted small">
          Formato: {{ recognizedData.format || '—' }} · RPM: {{ recognizedData.rpm || '—' }}
          <span v-if="recognizedData.suggestedShelfCode">· Código sugerido: {{ recognizedData.suggestedShelfCode }}</span>
        </p>
        <div v-if="recognizedData.tracks?.length" class="tracks">
          <details>
            <summary>Ver tracks ({{ recognizedData.tracks.length }})</summary>
            <ol>
              <li
                v-for="track in recognizedData.tracks"
                :key="`${track.side}-${track.number}-${track.title}`"
                :class="{ 'track-match': trackMatchesQuery(track) }"
              >
                <strong>{{ track.side }}</strong> #{{ track.number }} — {{ track.title }}
                <span class="muted">{{ track.composer }}</span>
                <span v-if="trackMatchesQuery(track)" class="match-pill">Coincide</span>
              </li>
            </ol>
          </details>
        </div>
      </article>
    </section>

    <section v-if="duplicateMatches.length" class="card">
      <p class="eyebrow">Posibles coincidencias en la colección</p>
      <ul>
        <li v-for="dup in duplicateMatches" :key="dup.id">
          {{ dup.artist }} — {{ dup.album }} ({{ dup.catalogNumber || 'Sin catálogo' }})
        </li>
      </ul>
    </section>

    <section v-if="trackMatches.length" class="card">
      <p class="eyebrow">Canciones ya presentes en la colección</p>
      <ul>
        <li v-for="match in trackMatches" :key="`${match.input.side}-${match.input.number}-${match.input.title}`">
          <strong>{{ match.input.side }} #{{ match.input.number }}</strong> — {{ match.input.title }}
          <ul>
            <li v-for="hit in match.hits" :key="`${hit.lpId}-${hit.track.title}`">
              {{ hit.lpArtist || 'Artista' }} — {{ hit.lpAlbum || 'Álbum' }} ({{ hit.track.side || '—' }} #{{
                hit.track.number
              }})
            </li>
          </ul>
        </li>
      </ul>
    </section>
  </main>
</template>

<style scoped>
.page {
  max-width: 960px;
  margin: 0 auto;
  padding: 2rem 1.25rem 3rem;
}
.page__header {
  margin-bottom: 1rem;
}
.eyebrow {
  letter-spacing: 0.04em;
  text-transform: uppercase;
  font-size: 0.8rem;
  color: var(--muted, #6b7280);
  margin: 0 0 0.25rem;
}
.muted {
  margin: 0;
  color: var(--muted, #6b7280);
}
.controls {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  align-items: center;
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
.card {
  background: var(--panel-bg, #ffffff);
  border: 1px solid var(--panel-border, #e5e7eb);
  border-radius: 12px;
  padding: 1rem;
  box-shadow: 0 8px 25px rgba(15, 23, 42, 0.05);
  margin-bottom: 1rem;
}
.results {
  display: grid;
  gap: 0.75rem;
  margin-top: 1rem;
}
.answer {
  margin-top: 1rem;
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
}
.filelist ul,
.tracks ol,
.card ul {
  margin: 0.35rem 0 0;
  padding-left: 1.1rem;
}
.tracks details {
  margin-top: 0.5rem;
}
.track-match {
  background: var(--tint, #ecfeff);
  border: 1px solid var(--blue-border, #bae6fd);
  border-radius: 8px;
  padding: 0.35rem 0.5rem;
}
.match-pill {
  display: inline-block;
  margin-left: 0.4rem;
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  background: var(--action-bg, #0ea5e9);
  color: #fff;
  border-radius: 999px;
  padding: 0.1rem 0.45rem;
}
.alert.error {
  background: var(--danger-bg, #fef2f2);
  border: 1px solid var(--danger-border, #fecdd3);
  color: var(--danger, #b91c1c);
  padding: 0.75rem;
  border-radius: 10px;
}
</style>
