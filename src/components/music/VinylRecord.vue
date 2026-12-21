<script setup>
defineProps({
  spinning: { type: Boolean, default: true },
  size: { type: Number, default: 280 }
})
</script>

<template>
  <div class="vinyl" :class="{ spinning }" :style="{ width: size + 'px', height: size + 'px' }" aria-hidden="true">
    <div class="vinyl__disc">
      <div class="vinyl__grooves"></div>
      <div class="vinyl__shine"></div>
      <div class="vinyl__label">
        <div class="vinyl__label-hole"></div>
      </div>
    </div>
  </div>
</template>
