<script setup>
import { auth, storage } from '@/services/firebase'
import { downloadPhoto } from '@/services/collectionPhotos'
import { ref, watch } from 'vue'
import { useNearViewport } from '@/composables/useNearViewport'
import { useAuthStore } from '@/stores/auth'

const props = defineProps({ photo: { type: [Blob, String], required: true }, thumbnail: Boolean })
const session = useAuthStore()
const element = ref()
const near = useNearViewport(element, 60, !props.thumbnail)
const ready = ref(false)
watch(near, visible => { if (visible) ready.value = true }, { immediate: true })
const url = ref('')
const failed = ref(false)
watch([() => props.photo, () => session.user?.uid, ready], async ([photo, uid, visible], _, cleanup) => {
  url.value = ''
  failed.value = false
  if (!uid || !visible) return
  let cancelled = false
  let src
  cleanup(() => {
    cancelled = true
    if (src) URL.revokeObjectURL(src)
  })
  try {
    const blob = photo instanceof Blob ? photo : await downloadPhoto(storage, uid, photo, props.thumbnail)
    if (cancelled || uid !== auth.currentUser?.uid) return
    src = URL.createObjectURL(blob)
    url.value = src
  } catch {
    if (!cancelled) failed.value = true
  }
}, { immediate: true })
</script>

<template>
  <img ref="element" :src="url || undefined" :alt="failed ? 'Foto no disponible' : ''" loading="lazy" />
</template>
