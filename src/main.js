import { clearPhotoCache, photoScope } from './services/photoCache'
import { storage } from './services/firebase'
import { clearPlayCounts } from './services/playCountService'
import { useLpStore } from './stores/lp'
import { useCollectionStore } from './stores/collections'
import { useShareStore } from './stores/share'
import { createApp, watch } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { useAuthStore } from './stores/auth'

const app = createApp(App)
const pinia = createPinia()
app.use(pinia)
const session = useAuthStore(pinia)
watch(() => session.user?.uid, (uid, previous) => {
  if (!previous || previous === uid) return
  clearPlayCounts()
  clearPhotoCache(photoScope(storage, previous)).catch(() => {})
  for (const store of [useLpStore, useCollectionStore, useShareStore]) store(pinia).$reset()
  sessionStorage.removeItem('semanticSearchViewState:v1')
  sessionStorage.removeItem('homeViewSearchState:v1')
  if (router.currentRoute.value.meta.requiresAuth) router.replace({ name: 'login' })
})
session.init()
app.use(router)
app.mount('#app')
