<script setup>
import { computed, ref, watch } from 'vue'
import { useAuth } from '../composables/useAuth'
import { getPlayCount, registerPlay } from '../services/playCountService'

const props = defineProps({
  item: { type: Object, default: null }
})
const emit = defineEmits(['close'])

const { user } = useAuth()
const playCount = ref(null)
const playLoading = ref(false)
const playSaving = ref(false)
const playMsg = ref('')

const visible = computed(() => !!props.item)

const cover = computed(() => props.item?.coverFrontUrl || props.item?.coverUrl || props.item?.sideAUrl || '')

const meta = computed(() => {
  if (!props.item) return []
  const i = props.item
  const rows = [
    ['Formato', i.format || i.formatRaw],
    ['Formato (original)', i.formatRaw && i.formatRaw !== i.format ? i.formatRaw : ''],
    ['Velocidad (RPM)', i.rpm],
    ['Año', i.year],
    ['País', i.country],
    ['Sello', i.label],
    ['Catálogo', i.catalogNumber],
    ['Código / Ubicación', i.locationCode || i.code],
    ['Colección', i.collectionName],
    ['Género', i.genre],
    ['Subgénero', i.subgenre],
    ['Edición', i.edition],
    ['Color', i.vinylColor],
    ['Peso', i.weight],
    ['Estado tapa', i.coverState],
    ['Estado disco', i.recordState],
    ['Código de barras', i.barcode],
    ['Matrix / Runout', i.matrixRunout],
    ['Fuente', i.informationSource]
  ]
  return rows.filter(([, v]) => v && String(v).trim())
})

const tracks = computed(() => {
  const t = props.item?.tracks || []
  return t.map((tr, idx) => ({
    n: tr.number || tr.trackNumber || idx + 1,
    title: tr.title || tr.name || 'Track sin título',
    composer: tr.composer || '',
    duration: tr.duration || '',
    side: tr.side || ''
  }))
})

async function loadCount() {
  if (!props.item?.id) return
  playLoading.value = true
  playMsg.value = ''
  try {
    playCount.value = await getPlayCount(props.item.id)
  } catch (e) {
    console.error(e)
    playCount.value = null
    playMsg.value = 'No se pudo leer el contador.'
  } finally {
    playLoading.value = false
  }
}

watch(() => props.item?.id, () => {
  playCount.value = null
  playMsg.value = ''
  if (props.item?.id) loadCount()
}, { immediate: true })

async function onPlay() {
  if (!props.item || playSaving.value) return
  playSaving.value = true
  playMsg.value = ''
  try {
    await registerPlay(props.item)
    playCount.value = (playCount.value ?? 0) + 1
    playMsg.value = 'Reproducción registrada.'
  } catch (e) {
    console.error(e)
    playMsg.value = e.message || 'No se pudo registrar la reproducción.'
  } finally {
    playSaving.value = false
  }
}

function onBackdrop(e) {
  if (e.target === e.currentTarget) emit('close')
}
</script>

<template>
  <div v-if="visible" class="detail-overlay" @click="onBackdrop" role="dialog" aria-modal="true">
    <div class="detail-sheet">
      <div class="d-flex justify-content-between align-items-start gap-2 mb-3">
        <div>
          <div class="text-uppercase small" style="color: var(--brass); letter-spacing:.08em;">{{ item.format || 'Disco' }} <span v-if="item.code">· {{ item.code }}</span></div>
          <h2 class="h4 mb-1" style="font-family: 'Palatino Linotype', Georgia, serif; color: var(--paper);">{{ item.title }}</h2>
          <div style="color: var(--muted);">{{ item.artist }}</div>
        </div>
        <button class="btn btn-outline-brass btn-sm" @click="$emit('close')" aria-label="Cerrar"><i class="bi bi-x-lg"></i></button>
      </div>

      <div class="row g-3">
        <div class="col-12 col-md-5">
          <div class="cover-frame">
            <img v-if="cover" :src="cover" :alt="`Portada de ${item.title}`" loading="lazy" />
            <div v-else class="cover-placeholder">
              <div>
                <i class="bi bi-vinyl" style="font-size:2rem; display:block; margin-bottom:8px;"></i>
                Sin portada<br><small>{{ item.title }}</small>
              </div>
            </div>
          </div>

          <div class="panel-dark p-3 mt-3">
            <div class="d-flex align-items-center justify-content-between gap-2 flex-wrap">
              <div>
                <div class="filter-label mb-1">Reproducciones</div>
                <div class="fs-4" style="color: var(--paper);">
                  <span v-if="playLoading">…</span>
                  <span v-else>{{ playCount ?? '—' }}</span>
                </div>
              </div>
              <button class="btn btn-brass" :disabled="!user || playSaving" @click="onPlay">
                <i class="bi bi-disc me-1"></i>
                <span v-if="playSaving">Registrando...</span>
                <span v-else>Reproducido</span>
              </button>
            </div>
            <div class="small mt-2" style="color: var(--muted);">
              <span v-if="!user">Inicia sesión para registrar reproducciones. (Público: solo lectura)</span>
              <span v-else>Se guardará en una colección separada de reproducciones.</span>
            </div>
            <div v-if="playMsg" class="small mt-2" :style="{ color: playMsg.includes('No se pudo') || playMsg.includes('Debes') ? '#f2a39a' : '#cfe6b8' }">{{ playMsg }}</div>
          </div>
        </div>

        <div class="col-12 col-md-7">
          <div class="panel-dark p-3 mb-3">
            <div class="filter-label mb-2">Ficha del disco</div>
            <div class="meta-grid">
              <div class="meta-item" v-for="[label, value] in meta" :key="label">
                <div class="meta-label">{{ label }}</div>
                <div class="meta-value">{{ value }}</div>
              </div>
            </div>
            <div v-if="item.notes" class="mt-3">
              <div class="meta-label mb-1">Notas</div>
              <div class="meta-value" style="white-space: pre-wrap;">{{ item.notes }}</div>
            </div>
          </div>

          <div class="panel-dark p-3" v-if="tracks.length">
            <div class="d-flex align-items-center justify-content-between mb-2">
              <div class="filter-label">Tracks</div>
              <span class="status-pill">{{ tracks.length }} pistas</span>
            </div>
            <ul class="track-list">
              <li v-for="t in tracks" :key="t.side + '-' + t.n + '-' + t.title">
                <span class="track-num">{{ t.n }}</span>
                <span>
                  <span style="color: var(--paper);">{{ t.title }}</span>
                  <small v-if="t.composer" style="color: var(--muted); display:block;">{{ t.composer }}</small>
                </span>
                <span class="track-side">{{ t.side }} <span v-if="t.duration">· {{ t.duration }}</span></span>
              </li>
            </ul>
          </div>

          <div class="panel-dark p-3" v-else>
            <div class="filter-label mb-1">Tracks</div>
            <div style="color: var(--muted); font-size: .9rem;">Este disco no tiene tracks cargados.</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
