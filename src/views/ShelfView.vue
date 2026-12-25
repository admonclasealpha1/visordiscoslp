<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import AlbumGallery3D from '../components/music/AlbumGallery3D.vue'
import AlbumDetails from '../components/music/AlbumDetails.vue'
import { useTheme } from '../composables/useTheme'
import { useLps } from '../composables/useLps'
import { useAuth } from '../composables/useAuth'

const { items, loading, error, load, formats, genres, artists } = useLps()
const { user } = useAuth()

const q = ref('')
const formatFilter = ref('Todos')
const genreFilter = ref('Todos')
const artistFilter = ref('Todos')
const selected = ref(null)
const filtersOpen = ref(false)
const searchButton = ref(null)
const searchInput = ref(null)
const hasFilters = computed(() =>
  !!q.value.trim() || [formatFilter, genreFilter, artistFilter].some(filter => filter.value !== 'Todos')
)
const { theme, toggleTheme } = useTheme()

async function toggleFilters() {
  filtersOpen.value = !filtersOpen.value
  await nextTick()
  if (filtersOpen.value) searchInput.value?.focus()
  else searchButton.value?.focus()
}

function loadActive() {
  const owner = user.value
  if (owner) return load({ uid: owner.uid, email: owner.email || '' })
}

onMounted(loadActive)

const filtered = computed(() => {
  const term = q.value.trim().toLowerCase()
  return items.value.filter(item => {
    if (formatFilter.value !== 'Todos' && item.format !== formatFilter.value) return false
    if (genreFilter.value !== 'Todos' && item.genre !== genreFilter.value) return false
    if (artistFilter.value !== 'Todos' && item.artist !== artistFilter.value) return false
    if (term) {
      const hay = [item.title, item.artist, item.code, item.catalogNumber, item.collectionName, item.label]
        .join(' ').toLowerCase()
      if (!hay.includes(term)) return false
    }
    return true
  })
})

const stats = computed(() => ({
  total: items.value.length,
  shown: filtered.value.length
}))

function clearFilters() {
  q.value = ''
  formatFilter.value = 'Todos'
  genreFilter.value = 'Todos'
  artistFilter.value = 'Todos'
}

function onSelectAlbum(item) {
  selected.value = item
}
function closeDetail() {
  selected.value = null
}

</script>

<template>
  <main class="shelf-page">
    <header class="shelf-header">
      <div>
        <h1>Estantería 3D</h1>
      </div>
      <div class="d-flex gap-2 align-items-center">
        <button class="btn btn-outline-brass" @click="toggleTheme"
          :aria-label="theme === 'light' ? 'Activar modo oscuro' : 'Activar modo claro'"
          :title="theme === 'light' ? 'Modo oscuro' : 'Modo claro'">
          <i class="bi" :class="theme === 'light' ? 'bi-moon' : 'bi-sun'"></i>
        </button>
        <button ref="searchButton" type="button" class="btn btn-brass"
          aria-controls="shelf-filters" :aria-expanded="filtersOpen" @click="toggleFilters">
          <i class="bi" :class="filtersOpen ? 'bi-chevron-up' : 'bi-search'" aria-hidden="true"></i>
          Buscar
          <span v-if="hasFilters" class="filter-indicator"><span class="visually-hidden">Filtros activos</span></span>
        </button>
      </div>
    </header>

    <section v-show="filtersOpen" id="shelf-filters" class="panel-dark shelf-filters"
      aria-label="Filtros de la colección" @keydown.esc.prevent="toggleFilters">
      <label>Buscar
        <input ref="searchInput" v-model="q" type="search" class="form-control" placeholder="Álbum, artista, código…">
      </label>
      <label>Formato
        <select v-model="formatFilter" class="form-select">
          <option>Todos</option><option v-for="f in formats" :key="f">{{ f }}</option>
        </select>
      </label>
      <label>Género
        <select v-model="genreFilter" class="form-select">
          <option>Todos</option><option v-for="g in genres" :key="g">{{ g }}</option>
        </select>
      </label>
      <label>Artista
        <select v-model="artistFilter" class="form-select">
          <option>Todos</option><option v-for="a in artists" :key="a">{{ a }}</option>
        </select>
      </label>
      <button class="btn btn-outline-brass" @click="clearFilters" aria-label="Limpiar filtros">Limpiar</button>
    </section>

    <section class="panel-dark shelf-gallery" aria-label="Discos">
      <div v-if="loading" class="empty-state" role="status">Cargando tu colección…</div>
      <div v-else-if="error" class="empty-state" role="alert">
        <p>{{ error }}</p>
        <button class="btn btn-outline-brass" @click="loadActive()">Reintentar</button>
      </div>
      <div v-else-if="!filtered.length" class="empty-state">
        <template v-if="stats.total">
          <p>No hay discos que coincidan con los filtros.</p>
          <button class="btn btn-outline-brass" @click="clearFilters">Limpiar filtros</button>
        </template>
        <template v-else>
          <p>Tu estantería está vacía.</p>
          <router-link class="btn btn-brass" to="/lp/nuevo">Agregar LP</router-link>
        </template>
      </div>
      <template v-else>
        <p class="shelf-count" aria-live="polite">{{ stats.shown === stats.total ? stats.total : stats.shown + ' de ' + stats.total }} {{ stats.total === 1 ? 'disco' : 'discos' }}</p>
        <AlbumGallery3D :items="filtered" @select="onSelectAlbum" />
      </template>
    </section>
  </main>
  <AlbumDetails :item="selected" @close="closeDetail" />
</template>
