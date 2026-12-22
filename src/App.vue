<script setup>
import { watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import bootstrap from 'bootstrap/dist/css/bootstrap.min.css?inline'
import icons from 'bootstrap-icons/font/bootstrap-icons.css?inline'
import shelf from './assets/main.css?inline'
import catalog from './assets/catalog.css?inline'

const route = useRoute()
const style = document.createElement('style')
document.head.appendChild(style)
watchEffect(() => {
  const inShelf = route.name === 'shelf'
  style.textContent = inShelf ? [bootstrap, icons, shelf].join('\n') : catalog
  if (inShelf) document.documentElement.dataset.theme = localStorage.getItem('vinyl-theme') || 'dark'
  else delete document.documentElement.dataset.theme
})
</script>

<template>
  <router-view />
</template>
