<script setup>
import { computed, ref } from 'vue'

const props = defineProps({
  item: { type: Object, required: true },
  selected: { type: Boolean, default: false }
})

const emit = defineEmits(['select', 'preview'])

const pointers = new Map()
const pinchScale = ref(1)
const lifting = ref(false)
let startDist = 0
let pinched = false
let raf = 0

function dist(a, b) {
  const dx = a.clientX - b.clientX
  const dy = a.clientY - b.clientY
  return Math.hypot(dx, dy)
}

function setPinchScale(v) {
  pinchScale.value = Math.max(1, Math.min(1.35, v))
}

function onPointerDown(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  pointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY })
  if (pointers.size === 2) {
    const [p1, p2] = Array.from(pointers.values())
    startDist = dist(p1, p2) || 1
    pinched = false
    lifting.value = true
  }
}

function onPointerMove(e) {
  if (!pointers.has(e.pointerId)) return
  pointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY })
  if (pointers.size === 2) {
    const [p1, p2] = Array.from(pointers.values())
    const d = dist(p1, p2) || 1
    const ratio = d / (startDist || d || 1)
    // Progressive feedback while spreading fingers
    setPinchScale(1 + (ratio - 1) * 0.35)
    if (!pinched && ratio > 1.22) {
      pinched = true
      // Small delay-like feel via rAF then emit
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        emit('preview', { item: props.item, rect: e.currentTarget?.getBoundingClientRect?.() || null })
      })
    }
  }
}

function resetPinch() {
  pointers.clear()
  startDist = 0
  lifting.value = false
  // keep pinched flag briefly to suppress click
  setTimeout(() => { pinched = false }, 180)
  pinchScale.value = 1
}

function onPointerUp(e) {
  pointers.delete(e.pointerId)
  if (pointers.size < 2) {
    if (lifting.value) resetPinch()
    else pointers.clear()
  }
}

function onClick(e) {
  if (pinched || lifting.value) {
    e.preventDefault()
    e.stopPropagation()
    return
  }
  emit('select', props.item)
}

function onDblClick() {
  emit('preview', { item: props.item, rect: null })
}

const palette = [
  ['#5a2d2a', '#2f1716'],
  ['#2f4a5f', '#172733'],
  ['#5b4a2f', '#2f2516'],
  ['#3f5a3f', '#1f2f20'],
  ['#6a3f2f', '#351f18'],
  ['#4a3f5f', '#262033'],
  ['#6b5a3a', '#3a2f1d'],
  ['#2f5a56', '#16302e']
]

function hash(str) {
  let h = 0
  for (let i = 0; i < str.length; i++) h = ((h << 5) - h) + str.charCodeAt(i) | 0
  return Math.abs(h)
}

const colors = computed(() => {
  const key = (props.item.artist || '') + '|' + (props.item.title || '')
  return palette[hash(key) % palette.length]
})

const formatClass = computed(() => {
  const f = (props.item.format || '').toLowerCase()
  if (f.includes('cd')) return 'format-cd'
  if (f.includes('cassette')) return 'format-cassette'
  return 'format-lp'
})

const formatLabel = computed(() => {
  const f = (props.item.format || '').toLowerCase()
  if (f.includes('cd')) return 'CD'
  if (f.includes('cassette')) return 'Cassette'
  return 'Vinilo LP'
})

const styleVars = computed(() => ({
  '--spine-top': colors.value[0],
  '--spine-bottom': colors.value[1],
  '--pinch-scale': String(pinchScale.value),
  zIndex: lifting.value || props.selected ? 8 : undefined
}))
</script>

<template>
  <button
    class="spine"
    :class="[formatClass, { selected, lifting }]"
    :style="styleVars"
    :title="`${item.title} — ${item.artist}`"
    @click="onClick"
    @dblclick.prevent="onDblClick"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @pointerleave="onPointerUp"
    :aria-label="`Abrir ${item.title} de ${item.artist}. Pellizca para ver portada.`"
  >
    <div class="spine-inner">
      <div class="spine-face">
        <div class="spine-text">
          <div class="spine-artist">{{ item.artist }}</div>
          <div class="spine-title">{{ item.title }}</div>
          <div class="spine-code" :title="item.code || ''">{{ item.code || '—' }}</div>
        </div>
        <div class="spine-format">{{ formatLabel }}</div>
        <div class="spine-peek" aria-hidden="true"><i class="bi bi-arrows-fullscreen"></i></div>
      </div>
      <div class="spine-edge" aria-hidden="true"></div>
    </div>
  </button>
</template>
