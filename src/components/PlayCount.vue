<script setup>
import { ref, watch } from 'vue'
import { useNearViewport } from '@/composables/useNearViewport'
import { getPlayCount } from '@/services/playCountService'

const props = defineProps({ lpId: String, defer: Boolean })
const element = ref(null)
const near = useNearViewport(element, 250, !props.defer)
const count = ref('…')

watch([() => props.lpId, near], async ([lpId, visible], [previous], onCleanup) => {
  if (lpId !== previous) count.value = '…'
  if (!visible) return
  if (!lpId) {
    count.value = 0
    return
  }
  let active = true
  onCleanup(() => { active = false })
  try {
    const total = await getPlayCount(lpId)
    if (active) count.value = total
  } catch {
    if (active) count.value = 'No disponible'
  }
}, { immediate: true })
</script>

<template>
  <span ref="element"><strong>Reproducciones:</strong> {{ count }}</span>
</template>
