<script setup>
import { computed, onBeforeUnmount, ref, watch, nextTick } from 'vue'
import gsap from 'gsap'
import { useAuth } from '../../composables/useAuth'
import { getPlayCount, registerPlay } from '../../services/playCountService'
import VinylRecord from './VinylRecord.vue'

const props = defineProps({
  item: { type: Object, default: null }
})
const emit = defineEmits(['close'])

const { user } = useAuth()
const playCount = ref(null)
const playLoading = ref(false)
const playSaving = ref(false)
const playMsg = ref('')
const sheetRef = ref(null)
const coverRef = ref(null)
const vinylRef = ref(null)
const contentRef = ref(null)
let tl = null

const visible = computed(() => !!props.item)
const cover = computed(() => props.item?.coverFrontUrl || props.item?.coverUrl || props.item?.sideAUrl || '')
const backCover = computed(() => props.item?.coverBackUrl || props.item?.sideBUrl || '')
const activeFace = ref('front')
const activeCover = computed(() => activeFace.value === 'back' && backCover.value ? backCover.value : cover.value)
watch(() => props.item?.id, () => { activeFace.value = 'front' })

const codeLabel = computed(() => (props.item?.code || props.item?.catalogNumber || 'SIN CODIGO').toString().trim())
function hashCode(str){ let h=0; const s=String(str||''); for(let i=0;i<s.length;i++) h=((h<<5)-h)+s.charCodeAt(i)|0; return Math.abs(h) }
const codeStyle = computed(() => { const h = hashCode(codeLabel.value || props.item?.id || ''); const hue=h%360; return { background:`linear-gradient(180deg, hsl(${hue} 45% 42%), hsl(${(hue+28)%360} 55% 30%))`, color:'#fff8e8', border:'1px solid rgba(255,255,255,.25)' } })

const meta = computed(() => {
  if (!props.item) return []
  const i = props.item
  const rows = [
    ['Formato', i.format || i.formatRaw],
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

function animateIn() {
  if (tl) { tl.kill(); tl = null }
  tl = gsap.timeline({ defaults: { ease: 'power2.out' } })
  if (sheetRef.value) tl.fromTo(sheetRef.value, { y: 40, opacity: 0.96 }, { y: 0, opacity: 1, duration: 0.28 }, 0)
  if (coverRef.value) tl.fromTo(coverRef.value, { x: 20, scale: 0.96, opacity: 0.8 }, { x: 0, scale: 1, opacity: 1, duration: 0.4 }, 0.02)
  if (vinylRef.value) tl.fromTo(vinylRef.value, { x: -30, rotate: -18, opacity: 0.7 }, { x: 0, rotate: 0, opacity: 1, duration: 0.55, ease: 'power3.out' }, 0.12)
  if (contentRef.value) tl.fromTo(contentRef.value, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.32 }, 0.12)
}

watch(() => props.item?.id, async () => {
  playCount.value = null
  playMsg.value = ''
  if (props.item?.id) {
    loadCount()
    await nextTick()
    animateIn()
  }
}, { immediate: true })

onBeforeUnmount(() => { if (tl) tl.kill() })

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
  if (e.target === e.currentTarget) closeWithAnimation()
}

function closeWithAnimation() {
  if (!sheetRef.value) { emit('close'); return }
  gsap.to(sheetRef.value, { y: 24, opacity: 0.98, duration: 0.2, ease: 'power2.in', onComplete: () => emit('close') })
}

// swipe down to close (mobile)
let touchStartY = 0
let touchDeltaY = 0
function onTouchStart(e){ touchStartY = e.touches?.[0]?.clientY || 0; touchDeltaY = 0 }
function onTouchMove(e){ const y = e.touches?.[0]?.clientY || 0; touchDeltaY = y - touchStartY }
function onTouchEnd(){ if (touchDeltaY > 90) closeWithAnimation(); touchStartY=0; touchDeltaY=0 }
</script>

<template>
  <Transition name="album-detail">
    <div v-if="visible" class="album-detail-overlay" @click="onBackdrop" role="dialog" aria-modal="true">
      <div ref="sheetRef" class="album-detail-sheet" @touchstart.passive="onTouchStart" @touchmove.passive="onTouchMove" @touchend.passive="onTouchEnd">
        <div class="album-detail-handle"></div>
        <div class="d-flex justify-content-between align-items-start gap-2 mb-3">
          <div style="min-width:0;">
            <div class="d-flex align-items-center gap-2 flex-wrap mb-1">
              <div class="text-uppercase small" style="color: var(--brass); letter-spacing:.08em;">{{ item.format || 'Disco' }}</div>
              <span v-if="item.locationColor" :style="{backgroundColor: item.locationColor}" :title="item.locationColor" style="width: 1rem; height: 1rem; display: inline-block; border: 1px solid currentColor; border-radius: 50%"></span>
              <span class="small px-2 py-1 rounded" :style="codeStyle" style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing:.04em;">{{ item.code || 'SIN CÓDIGO' }}</span>
            </div>
            <h2 class="h4 mb-1 text-truncate" style="font-family: 'Palatino Linotype', Georgia, serif; color: var(--paper);">{{ item.title }}</h2>
            <div style="color: var(--muted);" class="text-truncate">{{ item.artist }}</div>
          </div>
          <router-link v-if="user" class="btn btn-outline-brass btn-sm" :to="{ name: 'lp-edit', params: { id: item.id } }">Editar</router-link>
          <button class="btn btn-outline-brass btn-sm" @click="closeWithAnimation" aria-label="Cerrar"><i class="bi bi-x-lg"></i></button>
        </div>

        <div class="album-detail-grid">
          <div class="album-detail-area-visual">
            <div class="album-detail-visual">
              <div ref="vinylRef" class="album-detail-vinyl-wrap">
                <VinylRecord :spinning="true" :size="260" />
              </div>
              <div ref="coverRef" class="album-detail-cover">
                <img v-if="activeCover" :src="activeCover" :alt="`${activeFace === 'back' ? 'Carátula trasera' : 'Portada frontal'} de ${item.title}`" loading="lazy" />
                <div v-else class="album-detail-cover-fallback">
                  <i class="bi bi-vinyl"></i>
                  <div>{{ item.title }}</div>
                </div>
              </div>
            </div>
            <div class="d-flex gap-2 justify-content-center mt-2 flex-wrap" v-if="cover || backCover">
              <button class="btn btn-sm" :class="activeFace === 'front' ? 'btn-brass' : 'btn-outline-brass'" @click="activeFace='front'" :disabled="!cover">Frontal</button>
              <button class="btn btn-sm" :class="activeFace === 'back' ? 'btn-brass' : 'btn-outline-brass'" @click="activeFace='back'" :disabled="!backCover">Trasera</button>
            </div>
            <div class="small text-center mt-2" style="color: var(--muted);" v-if="!backCover">Este álbum no tiene carátula trasera cargada.</div>
          </div>

          <div class="album-detail-area-counter">
            <div class="panel-dark p-3 album-play-panel">
              <div class="d-flex align-items-center justify-content-between gap-2 flex-wrap">
                <div>
                  <div class="filter-label mb-1">Reproducciones</div>
                  <div class="fs-4 album-play-count" style="color: var(--paper);">
                    <span v-if="playLoading">…</span>
                    <span v-else>{{ playCount ?? '—' }}</span>
                  </div>
                </div>
                <button class="btn btn-brass album-play-btn" :disabled="!user || playSaving" @click="onPlay">
                  <i class="bi bi-disc me-1"></i>
                  <span v-if="playSaving">Registrando...</span>
                  <span v-else>Reproducido</span>
                </button>
              </div>
              <router-link v-if="user" class="btn btn-outline-brass mt-2 w-100" :to="{ name: 'listen', params: { id: item.id } }">
                <i class="bi bi-mic"></i> Escuchar y grabar
              </router-link>
              <div class="small mt-2 album-play-hint" style="color: var(--muted);">
                <span v-if="!user">Inicia sesión para registrar reproducciones. (Público: solo lectura)</span>
                <span v-else>Se guardará en una colección separada de reproducciones.</span>
              </div>
              <div v-if="playMsg" class="small mt-2" :style="{ color: playMsg.includes('No se pudo') || playMsg.includes('Debes') ? '#f2a39a' : '#cfe6b8' }">{{ playMsg }}</div>
            </div>
          </div>

          <div class="album-detail-area-tracks" ref="contentRef">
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

          <div class="album-detail-area-ficha">
            <div class="panel-dark p-3">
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
          </div>
        </div>
      </div>
    </div>
  </Transition>
</template>
