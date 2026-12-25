<script setup>
import { onBeforeUnmount, watchEffect } from 'vue'
import { useTheme } from './composables/useTheme'
import { useRoute } from 'vue-router'
import bootstrap from 'bootstrap/dist/css/bootstrap.min.css?inline'
import icons from 'bootstrap-icons/font/bootstrap-icons.css?inline'
import shelf from './assets/main.css?inline'
import catalog from './assets/catalog.css?inline'

const route = useRoute()
const style = document.createElement('style')
document.head.appendChild(style)
onBeforeUnmount(() => style.remove())
watchEffect(() => {
  const inShelf = route.name === 'shelf'
  style.textContent = inShelf ? [bootstrap, icons, catalog, shelf].join('\n') : catalog
})

const { theme } = useTheme()
watchEffect(() => {
  document.documentElement.dataset.theme = theme.value
  document.querySelector('meta[name="theme-color"]').content =
    theme.value === 'dark' ? '#0b1221' : '#f5f7fb'
})
</script>

<template>
  <router-view />
</template>
