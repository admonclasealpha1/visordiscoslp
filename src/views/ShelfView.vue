<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import CatalogLayout from '../CatalogLayout.vue'
import AlbumGallery3D from '../components/music/AlbumGallery3D.vue'
import AlbumDetails from '../components/music/AlbumDetails.vue'
import { useTheme } from '../composables/useTheme'
import { useLps } from '../composables/useLps'
import { useAuth } from '../composables/useAuth'

const { items, loading, error, load, formats, genres, artists } = useLps()
const { user, login, authReady } = useAuth()

const q = ref('')
const formatFilter = ref('Todos')
const genreFilter = ref('Todos')
const artistFilter = ref('Todos')
const selected = ref(null)
const filtersOpen = ref(false)
const activeFilters = computed(() =>
  [formatFilter, genreFilter, artistFilter].filter(filter => filter.value !== 'Todos').length
)
const loginEmail = ref('')
const loginPassword = ref('')
const loginError = ref('')
const loginLoading = ref(false)
const { theme, toggleTheme } = useTheme()

const activeOwner = computed(() => {
  if (user.value?.uid) return { uid: user.value.uid, email: user.value.email || '' }
  return null
})

function loadActive() {
  const o = activeOwner.value
  if (!o) return load()
  return load({ uid: o.uid, email: o.email })
}

onMounted(() => {
  if (user.value?.uid) loadActive()
})

watch(() => user.value?.uid, (uid) => {
  selected.value = null
  clearFilters()
  if (uid) {
    loadActive()
  } else {
    loadActive()
  }
})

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

async function doLogin() {
  loginError.value = ''
  loginLoading.value = true
  try {
    await login(loginEmail.value, loginPassword.value)
    loginPassword.value = ''
  } catch (e) {
    console.error(e)
    loginError.value = 'No se pudo iniciar sesión. Revisa correo y contraseña.'
  } finally {
    loginLoading.value = false
  }
}

</script>

<template>
  <CatalogLayout>
    <main class="shelf-page">
      <header class="shelf-header">
        <div>
          <p class="eyebrow">{{ user ? 'Mi colección' : 'DiscoLP' }}</p>
          <h1>Estantería 3D</h1>
        </div>
        <div class="d-flex gap-2 align-items-center">
          <button class="btn btn-outline-brass" @click="toggleTheme"
            :aria-label="theme === 'light' ? 'Activar modo oscuro' : 'Activar modo claro'"
            :title="theme === 'light' ? 'Modo oscuro' : 'Modo claro'">
            <i class="bi" :class="theme === 'light' ? 'bi-moon' : 'bi-sun'"></i>
          </button>
          <router-link class="btn btn-brass" :to="user ? '/gestion' : '/login'">Gestionar</router-link>
        </div>
      </header>

      <div v-if="!authReady" role="status" class="empty-state">Cargando sesión…</div>
      <section v-else-if="!user" class="panel-dark shelf-login">
        <form @submit.prevent="doLogin">
          <h2>Mi colección</h2>
          <p>Inicia sesión para explorar tus vinilos, CD y casetes.</p>
          <label>Correo electrónico
            <input v-model.trim="loginEmail" type="email" autocomplete="username" class="form-control" required>
          </label>
          <label>Contraseña
            <input v-model="loginPassword" type="password" autocomplete="current-password" class="form-control" required>
          </label>
          <div v-if="loginError" role="alert" style="color:var(--danger)">{{ loginError }}</div>
          <button class="btn btn-brass" :disabled="loginLoading">{{ loginLoading ? 'Entrando…' : 'Entrar' }}</button>
        </form>
        <div class="shelf-art" aria-hidden="true"><div class="sleeve"></div></div>
      </section>

      <template v-else>
        <section class="panel-dark shelf-filters" :class="{ expanded: filtersOpen }" aria-label="Filtros de la colección">
          <label>Buscar
            <input v-model="q" type="search" class="form-control" placeholder="Álbum, artista, código…">
          </label>
          <button class="btn btn-outline-brass filters-toggle" :aria-expanded="filtersOpen" @click="filtersOpen = !filtersOpen">
            <i class="bi bi-sliders"></i> Filtros{{ activeFilters ? ' (' + activeFilters + ')' : '' }}
          </button>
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
      </template>
    </main>
    <AlbumDetails :item="selected" @close="closeDetail" />
  </CatalogLayout>
</template>
