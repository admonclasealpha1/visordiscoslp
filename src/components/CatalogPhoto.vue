<script setup>
import { ref, watch } from 'vue'
import { useNearViewport } from '@/composables/useNearViewport'

const props = defineProps({ src: String, alt: String })
const photo = ref(null)
const near = useNearViewport(photo, 100)
const displayed = ref()
watch([near, () => props.src], ([visible, url], [, previous]) => {
  if (visible) displayed.value = url
  else if (url !== previous) displayed.value = undefined
})
</script>

<template>
  <img ref="photo" :src="displayed" :alt="alt" decoding="async" loading="lazy" />
</template>

<style scoped>
img:not([src]) {
  color: transparent;
  background-color: var(--subtle-bg, #f1f5f9);
}
</style>
