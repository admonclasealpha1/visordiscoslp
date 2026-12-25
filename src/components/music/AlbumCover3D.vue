<script setup>
import { computed } from 'vue'

const props = defineProps({
  item: { type: Object, required: true },
  index: { type: Number, required: true },
  transform: { type: Object, required: true },
  size: { type: Number, default: 260 },
  thickness: { type: Number, default: 14 },
  expansion: { type: Number, default: 0 }
})

defineEmits(['select'])

const cover = computed(() => props.item.coverFrontUrl || props.item.coverUrl || props.item.sideAUrl || '')
const backCover = computed(() => props.item.coverBackUrl || props.item.sideBUrl || '')

const codeLabel = computed(() => (props.item.code || props.item.catalogNumber || 'SIN CODIGO').toString().trim())

function hashCode(str) {
  let h = 0
  const s = String(str || '')
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h) + s.charCodeAt(i) | 0
  return Math.abs(h)
}

const spinePalette = [
  ['#6b3a2f', '#3a1d17'],
  ['#2f4f66', '#182a38'],
  ['#6a5a35', '#352b17'],
  ['#3f6142', '#1f3121'],
  ['#7a4635', '#3d231b'],
  ['#56476f', '#2a2338'],
  ['#6f5c3a', '#3a2f1d'],
  ['#2f5f5a', '#173231'],
  ['#7a5a2f', '#3f2d16'],
  ['#4a5f3a', '#24301d']
]

const spineColors = computed(() => {
  const key = (props.item.artist || '') + '|' + (props.item.title || '') + '|' + (props.item.id || '')
  return spinePalette[hashCode(key) % spinePalette.length]
})

const codeStyle = computed(() => {
  const h = hashCode(codeLabel.value || props.item.id || props.item.title)
  const hue = h % 360
  const hue2 = (hue + 28) % 360
  return {
    '--code-bg': `hsl(${hue} 52% 44%)`,
    '--code-bg2': `hsl(${hue2} 60% 30%)`,
    '--code-text': '#fff8e8'
  }
})

const spineCodeStyle = computed(() => {
  const color = props.item.locationColor?.trim()
  if (!/^#[0-9a-f]{6}$/i.test(color)) return codeStyle.value

  // Compara el contraste de negro y blanco con la luminancia del color guardado.
  const [r, g, b] = color.slice(1).match(/../g).map(hex => {
    const channel = parseInt(hex, 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return { background: color, color: luminance > 0.179 ? '#000' : '#fff' }
})

const rootStyle = computed(() => {
  const t = props.transform
  return {
    width: props.size + 'px',
    height: props.size + 'px',
    '--w': props.size + 'px',
    '--h': props.size + 'px',
    '--spine-top': spineColors.value[0],
    '--spine-bottom': spineColors.value[1],
    transform: `translate3d(${t.x}px, ${t.y}px, ${t.z}px) rotateY(${t.rotateY}deg) rotateZ(${t.rotateZ || 0}deg) scale(${t.scale})`,
    zIndex: t.zIndex,
    opacity: t.opacity,
    '--album-thickness': props.thickness + 'px'
  }
})

const spineArtist = computed(() => {
  const a = (props.item.artist || '').trim()
  return (!a || a === 'Artista no definido') ? 'Artista' : a
})
const spineTitle = computed(() => {
  const t = (props.item.title || '').trim()
  return (!t || t === 'Álbum sin título') ? 'Sin título' : t
})
const showSpineText = computed(() => true)
</script>

<template>
  <button
    class="album3d"
    :style="rootStyle"
    :data-index="index"
    @click="$emit('select', item, index)"
    :aria-label="`Abrir ${item.title} de ${item.artist}`"
    :title="`${item.title} — ${item.artist}`"
  >
    <div class="album3d__object">
      <!-- Front cover -->
      <div class="album3d__face album3d__front">
        <img v-if="cover" :src="cover" :alt="`Portada ${item.title}`" loading="lazy" draggable="false" />
        <div v-else class="album3d__fallback">
          <div class="album3d__fallback-title">{{ item.title }}</div>
          <div class="album3d__fallback-artist">{{ item.artist }}</div>
        </div>
        <div class="album3d__sheen"></div>
      </div>

      <!-- Back cover -->
      <div class="album3d__face album3d__back" :class="{ 'has-image': !!backCover }">
        <img v-if="backCover" :src="backCover" :alt="`Carátula trasera ${item.title}`" loading="lazy" draggable="false" />
        <div v-else class="album3d__back-inner">
          <div class="album3d__back-code" :style="codeStyle">{{ codeLabel }}</div>
          <div class="album3d__back-title">{{ item.title }}</div>
          <div class="album3d__back-artist">{{ item.artist }}</div>
        </div>
        <div class="album3d__sheen"></div>
      </div>

      <!-- Spine / Lomo (visible in shelf/compact view) -->
      <div class="album3d__face album3d__spine">
        <div class="album3d__spine-inner">
          <span class="album3d__spine-artist" :title="item.artist">{{ spineArtist }}</span>
          <span class="album3d__spine-title" :title="item.title">{{ spineTitle }}</span>
          <span class="album3d__spine-code" :style="spineCodeStyle" :title="`Código: ${codeLabel}`">{{ codeLabel }}</span>
        </div>
      </div>

      <!-- Outer edge (opposite side, pages) -->
      <div class="album3d__face album3d__edge"></div>

      <!-- Top/bottom thickness hints -->
      <div class="album3d__face album3d__top"></div>
      <div class="album3d__face album3d__bottom"></div>
    </div>
  </button>
</template>
