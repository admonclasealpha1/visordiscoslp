<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import AlbumGallery3D from '../components/music/AlbumGallery3D.vue'
import AlbumDetails from '../components/music/AlbumDetails.vue'
import { useLps } from '../composables/useLps'
import CatalogControls from '@/components/CatalogControls.vue'
import { useCatalogQuery } from '@/composables/useCatalogQuery'
import { useAuth } from '../composables/useAuth'

const { items, loading, error, load } = useLps()
const { user } = useAuth()

// Las búsquedas usan las fichas originales. El visor conserva su representación 3D.
const records = computed(() => items.value.map(item => item.raw))
const albums = computed(() => new Map(items.value.map(item => [item.id, item])))
const query = useCatalogQuery(records, { shelf: true })
const { term, activeFilters, filteredItems, resetFilters } = query
const filtered = computed(() => filteredItems.value.map(lp => albums.value.get(lp.id)))
const selected = ref(null)
const searchOpen = ref(false)
const searchButton = ref(null)
const controls = ref(null)
const gallery = ref(null)
const hasFilters = computed(() => !!term.value.trim() || activeFilters.value > 0)

async function toggleSearch() {
  searchOpen.value = !searchOpen.value
  await nextTick()
  if (searchOpen.value) controls.value?.focus()
  else searchButton.value?.focus()
}

function loadActive() {
  const owner = user.value
  if (owner) return load({ uid: owner.uid, email: owner.email || '' })
}

const storageKey = 'shelfSearchState:v1'
const uid = user.value?.uid
function rememberSearch() {
  if (!uid || uid !== user.value?.uid || !query.preferences.value.rememberSearch) return
  try {
    sessionStorage.setItem(storageKey, JSON.stringify({
      ...query.snapshot(), uid, timestamp: Date.now(), defaults: query.defaults.value,
    }))
  } catch { /* La búsqueda también funciona sin almacenamiento de sesión. */ }
}

onMounted(() => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey))
    if (uid && query.preferences.value.rememberSearch && saved?.uid === uid && saved.defaults === query.defaults.value
      && Date.now() - saved.timestamp < 6 * 60 * 60 * 1000) query.restore(saved)
  } catch { /* Usar los valores iniciales. */ }
  window.addEventListener('pagehide', rememberSearch)
  loadActive()
})
onBeforeUnmount(() => {
  window.removeEventListener('pagehide', rememberSearch)
  rememberSearch()
})

function clearFilters() {
  term.value = ''
  resetFilters()
}

function onSelectAlbum(item) {
  selected.value = item
}
function closeDetail() {
  gallery.value?.closeDetail()
  selected.value = null
}

</script>

<template>
  <main class="shelf-page">
    <header class="shelf-header">
      <div>
        <h1>Estantería 3D</h1>
      </div>
      <button ref="searchButton" type="button" class="btn btn-brass"
        aria-controls="shelf-filters" :aria-expanded="searchOpen" @click="toggleSearch">
        <i class="bi" :class="searchOpen ? 'bi-chevron-up' : 'bi-search'" aria-hidden="true"></i>
        Buscar
        <span v-if="hasFilters" class="filter-indicator"><span class="visually-hidden">Filtros activos</span></span>
      </button>
    </header>

    <section v-show="searchOpen" id="shelf-filters" class="panel-dark shelf-filters"
      aria-label="Filtros de la colección" @keydown.esc.prevent="toggleSearch">
      <CatalogControls ref="controls" :query="query" shelf @submit="toggleSearch">
        <template #count>
          <button type="button" class="btn btn-outline-brass btn-sm" :disabled="!hasFilters"
            @click="clearFilters">Limpiar todo</button>
        </template>
      </CatalogControls>
    </section>

    <section class="panel-dark shelf-gallery" aria-label="Discos">
      <div v-if="loading" class="empty-state" role="status">Cargando tu colección…</div>
      <div v-else-if="error" class="empty-state" role="alert">
        <p>{{ error }}</p>
        <button class="btn btn-outline-brass" @click="loadActive()">Reintentar</button>
      </div>
      <div v-else-if="!filtered.length" class="empty-state">
        <template v-if="items.length">
          <p>No hay discos que coincidan con los filtros.</p>
          <button class="btn btn-outline-brass" @click="clearFilters">Ver todos los discos</button>
        </template>
        <template v-else>
          <p>Tu estantería está vacía.</p>
          <router-link class="btn btn-brass" to="/lp/nuevo">Agregar LP</router-link>
        </template>
      </div>
      <template v-else>
        <p class="shelf-count" aria-live="polite">{{ filtered.length === items.length ? items.length : filtered.length + ' de ' + items.length }} {{ items.length === 1 ? 'disco' : 'discos' }}</p>
        <AlbumGallery3D ref="gallery" :items="filtered" @select="onSelectAlbum" />
      </template>
    </section>
  </main>
  <AlbumDetails :item="selected" @close="closeDetail" />
</template>
