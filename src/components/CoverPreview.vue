<script setup>
import { computed, ref, watch } from 'vue'

const props = defineProps({
  item: { type: Object, default: null }
})
const emit = defineEmits(['close', 'open-detail'])

const scale = ref(1)
const tx = ref(0)
const ty = ref(0)
const pointers = new Map()
const entering = ref(false)
let pinchStartDist = 0
let pinchStartScale = 1
let lastPan = null

const cover = computed(() => props.item?.coverFrontUrl || props.item?.coverUrl || props.item?.sideAUrl || props.item?.sideBUrl || '')
const visible = computed(() => !!props.item)

watch(() => props.item?.id, () => {
  resetZoom()
  if (props.item) {
    entering.value = true
    requestAnimationFrame(() => { entering.value = false })
  }
})

function resetZoom() {
  scale.value = 1
  tx.value = 0
  ty.value = 0
  pointers.clear()
  pinchStartDist = 0
  pinchStartScale = 1
  lastPan = null
}

function distance(a, b) {
  const dx = a.clientX - b.clientX
  const dy = a.clientY - b.clientY
  return Math.hypot(dx, dy)
}

function clamp(v, min, max) { return Math.min(max, Math.max(min, v)) }

function onPointerDown(e) {
  e.currentTarget.setPointerCapture?.(e.pointerId)
  pointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY })
  if (pointers.size === 2) {
    const [p1, p2] = Array.from(pointers.values())
    pinchStartDist = distance(p1, p2) || 1
    pinchStartScale = scale.value
    lastPan = null
  } else if (pointers.size === 1) {
    lastPan = { x: e.clientX, y: e.clientY }
  }
}

function onPointerMove(e) {
  if (!pointers.has(e.pointerId)) return
  pointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY })

  if (pointers.size === 2) {
    const [p1, p2] = Array.from(pointers.values())
    const d = distance(p1, p2) || 1
    const next = pinchStartScale * (d / pinchStartDist)
    scale.value = clamp(next, 1, 4)
    if (scale.value === 1) { tx.value = 0; ty.value = 0 }
  } else if (pointers.size === 1 && scale.value > 1 && lastPan) {
    const dx = e.clientX - lastPan.x
    const dy = e.clientY - lastPan.y
    tx.value += dx
    ty.value += dy
    lastPan = { x: e.clientX, y: e.clientY }
  }
}

function onPointerUp(e) {
  pointers.delete(e.pointerId)
  if (pointers.size < 2) {
    pinchStartDist = 0
    pinchStartScale = scale.value
  }
  if (pointers.size === 1) {
    const remaining = Array.from(pointers.values())[0]
    lastPan = { x: remaining.clientX, y: remaining.clientY }
  } else {
    lastPan = null
  }
}

function onWheel(e) {
  e.preventDefault()
  const delta = e.deltaY < 0 ? 0.12 : -0.12
  scale.value = clamp(scale.value + delta, 1, 4)
  if (scale.value === 1) { tx.value = 0; ty.value = 0 }
}

function onDblClick() {
  if (scale.value > 1) resetZoom()
  else scale.value = 2
}

function onBackdrop(e) {
  if (e.target === e.currentTarget) emit('close')
}
</script>

<template>
  <div v-if="visible" class="cover-preview-overlay" :class="{ entering }" @click="onBackdrop" role="dialog" aria-modal="true">
    <div class="cover-preview-sheet">
      <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
        <div style="min-width:0;">
          <div class="text-uppercase small" style="color: var(--brass); letter-spacing:.08em;">{{ item.format || 'Disco' }} <span v-if="item.code">· {{ item.code }}</span></div>
          <h2 class="h5 mb-0 text-truncate" style="font-family: 'Palatino Linotype', Georgia, serif; color: var(--paper);">{{ item.title }}</h2>
          <div class="small text-truncate" style="color: var(--muted);">{{ item.artist }}</div>
        </div>
        <button class="btn btn-outline-brass btn-sm" @click="$emit('close')" aria-label="Cerrar"><i class="bi bi-x-lg"></i></button>
      </div>

      <div class="cover-preview-layout">
        <div class="cover-preview-spine" aria-hidden="true">
          <div class="cover-preview-spine-inner">
            <span class="spine-mini-artist">{{ item.artist }}</span>
            <span class="spine-mini-title">{{ item.title }}</span>
            <span class="spine-mini-code">{{ item.code || '—' }}</span>
          </div>
        </div>

        <div
          class="cover-preview-stage"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerUp"
          @pointerleave="onPointerUp"
          @wheel.prevent="onWheel"
          @dblclick="onDblClick"
        >
          <div class="cover-preview-zoom-hint" v-if="scale === 1">
            <i class="bi bi-arrows-expand"></i> Pellizca para acercar
          </div>
          <img
            v-if="cover"
            :src="cover"
            :alt="`Portada de ${item.title}`"
            class="cover-preview-img"
            :style="{ transform: `translate(${tx}px, ${ty}px) scale(${scale})` }"
            draggable="false"
          />
          <div v-else class="cover-preview-placeholder">
            <i class="bi bi-vinyl"></i>
            <div>Sin portada</div>
            <small>{{ item.title }}</small>
          </div>
        </div>
      </div>

      <div class="d-flex gap-2 justify-content-between align-items-center mt-3 flex-wrap">
        <div class="small" style="color: var(--muted);">
          <span v-if="cover">Acercaste el disco: ahora estás viendo la portada frontal. Pellizca otra vez para hacer zoom.</span>
          <span v-else>Este disco no tiene imagen de portada cargada.</span>
        </div>
        <div class="d-flex gap-2">
          <button class="btn btn-outline-brass btn-sm" @click="resetZoom" v-if="scale !== 1">Restablecer zoom</button>
          <button class="btn btn-brass btn-sm" @click="$emit('open-detail')"><i class="bi bi-card-text me-1"></i>Ver detalle completo</button>
        </div>
      </div>
    </div>
  </div>
</template>
