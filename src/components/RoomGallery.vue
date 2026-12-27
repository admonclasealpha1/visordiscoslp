<script setup>
import { ref } from 'vue'
import CollectionPhoto from './CollectionPhoto.vue'

const props = defineProps({ photos: { type: Array, required: true }, name: { type: String, required: true } })
const viewer = ref()
const current = ref(null)
function open(index) {
  current.value = index
  viewer.value.showModal()
}
function move(delta) {
  const n = props.photos.length
  current.value = (current.value + delta + n) % n
}
</script>

<template>
  <div class="strip" role="group" :aria-label="'Fotos de ' + name">
    <button v-for="(photo, index) in photos" :key="index" @click="open(index)"
      :aria-label="'Ampliar foto ' + (index + 1) + ' de ' + name">
      <CollectionPhoto thumbnail :photo="photo" />
    </button>
  </div>
  <dialog ref="viewer" :aria-label="'Fotos de ' + name" @close="current = null"
    @keydown.stop @keydown.left.prevent="move(-1)" @keydown.right.prevent="move(1)">
    <div class="bar">
      <b>{{ name }}</b>
      <button aria-label="Cerrar galería" autofocus @click="viewer.close()">×</button>
    </div>
    <CollectionPhoto v-if="current !== null" :photo="photos[current]" :alt="name + ', foto ' + (current + 1)" />
    <div class="controls" v-if="photos.length > 1">
      <button aria-label="Foto anterior" @click="move(-1)">‹</button>
      <span aria-live="polite">{{ current + 1 }} de {{ photos.length }}</span>
      <button aria-label="Foto siguiente" @click="move(1)">›</button>
    </div>
  </dialog>
</template>

<style scoped>
.strip { display: flex; overflow-x: auto; scroll-snap-type: x proximity; gap: .75rem; padding-bottom: .9rem; }
button { border: none; padding: 0; cursor: pointer; border-radius: 12px; overflow: hidden; background: var(--card); }
.strip button { flex: 1 0 min(78%,280px); scroll-snap-align: start; cursor: zoom-in; }
.strip button:focus-visible { outline: 3px solid var(--accent); outline-offset: -4px; }
.strip img { width: 100%; height: clamp(170px,18vw,240px); object-fit: cover; display: block; }
dialog { width: min(1100px,95vw); padding: .7rem; border: 0; border-radius: 16px; color: white; background: #101927; }
dialog::backdrop { background: #020711db; }
dialog img { display: block; width: 100%; height: calc(88dvh - 120px); object-fit: contain; }
.bar,.controls { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: .25rem .5rem; }
.controls { justify-content: center; }
dialog button { flex: none; width: 44px; height: 44px; background: #ffffff1a; color: white; font-size: 1.8rem; }
dialog button:hover { background: #0369a1; }
</style>
