<script setup>
import { ref, watch } from 'vue'
import { getPlayCount } from '@/services/playCountService'

const props = defineProps({ lpId: String })
const count = ref('…')

watch(() => props.lpId, async (lpId, previous, onCleanup) => {
  if (!lpId) {
    count.value = 0
    return
  }
  let active = true
  onCleanup(() => { active = false })
  count.value = '…'
  try {
    const total = await getPlayCount(lpId)
    if (active) count.value = total
  } catch {
    if (active) count.value = 'No disponible'
  }
}, { immediate: true })
</script>

<template>
  <span><strong>Reproducciones:</strong> {{ count }}</span>
</template>
