<script setup>
import { computed, toRef } from 'vue'
import { galleryConfig } from '../../config/albumGalleryConfig'
import { useAlbumGallery } from '../../composables/useAlbumGallery'
import AlbumCover3D from './AlbumCover3D.vue'

const props = defineProps({
  items: { type: Array, default: () => [] }
})
const emit = defineEmits(['select'])

const itemsRef = toRef(props, 'items')
const gallery = useAlbumGallery(itemsRef, { onSelect: (item, index) => emit('select', item, index) })

const {
  viewportRef,
  scrollPosition,
  expansionProgress,
  isDragging,
  isPinching,
  dragMoved,
  coverSize,
  visibleItems,
  total,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onWheel,
  selectAlbum
} = gallery

const stageStyle = computed(() => ({
  perspective: galleryConfig.perspective + 'px'
}))

const hint = computed(() => {
  if (isPinching.value) return 'Ajustando apertura…'
  if (expansionProgress.value < 0.15) return 'Pellizca con dos dedos para abrir la colección. Arrastra para explorar.'
  return 'Arrastra para explorar: a la derecha verás portadas frontales y a la izquierda carátulas traseras. Toca para abrir la ficha.'
})

function onSelect(item, index) {
  // Click is also handled on pointer-up (whole album hit area). Keep as fallback.
  if (isDragging.value || isPinching.value || dragMoved.value) return
  // avoid double-open if pointerup already selected it
  if (gallery.selectedAlbum?.value?.id === item.id) return
  selectAlbum(item, index)
  emit('select', item, index)
}

defineExpose({ closeDetail: gallery.closeDetail, selectedAlbum: gallery.selectedAlbum, scrollPosition, expansionProgress })
</script>

<template>
  <div class="album-gallery3d" :class="{ 'is-dragging': isDragging, 'is-pinching': isPinching }">
    <div class="album-gallery3d__topbar">
      <div class="album-gallery3d__hint">
        <i class="bi" :class="isPinching ? 'bi-arrows-expand' : 'bi-hand-index-thumb'"></i>
        <span>{{ hint }}</span>
      </div>
      <div class="album-gallery3d__counter">
        <span class="album-gallery3d__counter-dot"></span>
        {{ Math.round(scrollPosition) + 1 }} / {{ total }}
      </div>
    </div>

    <div
      ref="viewportRef"
      class="album-gallery3d__viewport"
      :style="stageStyle"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @pointerleave="onPointerUp"
    >
      <div class="album-gallery3d__floor"></div>
      <div class="album-gallery3d__stage">
        <AlbumCover3D
          v-for="entry in visibleItems"
          :key="entry.item.id"
          :item="entry.item"
          :index="entry.index"
          :transform="entry.transform"
          :size="coverSize"
          :thickness="galleryConfig.albumThickness"
          :expansion="expansionProgress"
          @select="onSelect"
        />
      </div>
    </div>

    <div class="album-gallery3d__controls">
      <label class="album-gallery3d__range-label">
        <span><i class="bi bi-arrows-collapse-vertical me-1"></i>Apertura</span>
        <input
          class="album-gallery3d__range"
          type="range"
          min="0"
          max="1"
          step="0.01"
          :value="expansionProgress"
          @input="gallery.setExpansion(parseFloat($event.target.value))"
        />
      </label>
    </div>
  </div>
</template>
late>
