<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import AlbumGallery3D from '../components/music/AlbumGallery3D.vue'
import AlbumDetails from '../components/music/AlbumDetails.vue'
import { useLps } from '../composables/useLps'
import { useAuth } from '../composables/useAuth'

const { items, loading, error, load, formats, genres, artists } = useLps()
const { user, login, logout, authReady } = useAuth()

const q = ref('')
const formatFilter = ref('Todos')
const genreFilter = ref('Todos')
const artistFilter = ref('Todos')
const selected = ref(null)
const showLogin = ref(false)
const loginEmail = ref('')
const loginPassword = ref('')
const loginError = ref('')
const loginLoading = ref(false)
const theme = ref(document.documentElement.dataset.theme || 'dark')

const activeOwner = computed(() => {
  if (user.value?.uid) return { uid: user.value.uid, email: user.value.email || '' }
  return null
})

function applyTheme(next) {
  theme.value = next
  document.documentElement.dataset.theme = next
  localStorage.setItem('vinyl-theme', next)
}

function toggleTheme() {
  applyTheme(theme.value === 'dark' ? 'light' : 'dark')
}

function loadActive() {
  const o = activeOwner.value
  if (!o) return load()
  return load({ uid: o.uid, email: o.email })
}

onMounted(() => {
  applyTheme(theme.value)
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
    showLogin.value = false
    loginPassword.value = ''
  } catch (e) {
    console.error(e)
    loginError.value = 'No se pudo iniciar sesión. Revisa correo y contraseña.'
  } finally {
    loginLoading.value = false
  }
}

async function doLogout() {
  await logout()
  selected.value = null
  clearFilters()
}
</script>

<template>
  <div class="app-shell">
    <header class="topbar">
      <div class="container-fluid px-3 px-md-4 py-2">
        <div class="d-flex align-items-center justify-content-between gap-2">
          <div class="brand-mark">
            Mi Colección
            <small>Vinilos, cassettes y CD</small>
          </div>
          <div class="d-flex align-items-center gap-2">
            <router-link class="btn btn-outline-brass btn-sm" :to="user ? '/gestion' : '/login'">Gestionar</router-link>
            <span class="status-pill d-none d-sm-inline-flex" v-if="user">
              <i class="bi bi-vinyl"></i> {{ stats.shown }} / {{ stats.total }}
            </span>
            <button class="btn btn-outline-brass btn-sm" @click="toggleTheme" :title="theme === 'dark' ? 'Cambiar a vista clara' : 'Cambiar a vista oscura'">
              <i class="bi" :class="theme === 'dark' ? 'bi-sun' : 'bi-moon-stars'"></i>
              <span class="ms-1 d-none d-sm-inline">{{ theme === 'dark' ? 'Clara' : 'Oscura' }}</span>
            </button>
            <button v-if="!user" class="btn btn-outline-brass btn-sm" @click="showLogin = !showLogin">
              <i class="bi bi-person"></i><span class="ms-1 d-none d-sm-inline">Entrar</span>
            </button>
            <button v-else class="btn btn-outline-brass btn-sm" @click="doLogout" title="Cerrar sesión">
              <i class="bi bi-box-arrow-right"></i><span class="ms-1 d-none d-sm-inline">Salir</span>
            </button>
          </div>
        </div>

        <div v-if="showLogin && !user" class="panel-dark p-3 mt-2">
          <div class="row g-2 align-items-end">
            <div class="col-12 col-md-4">
              <label class="filter-label mb-1">Correo</label>
              <input v-model="loginEmail" type="email" class="form-control form-control-sm" placeholder="correo@ejemplo.com" />
            </div>
            <div class="col-12 col-md-4">
              <label class="filter-label mb-1">Contraseña</label>
              <input v-model="loginPassword" type="password" class="form-control form-control-sm" placeholder="Contraseña" @keyup.enter="doLogin" />
            </div>
            <div class="col-12 col-md-4 d-flex gap-2">
              <button class="btn btn-brass btn-sm" :disabled="loginLoading" @click="doLogin">
                {{ loginLoading ? 'Entrando...' : 'Entrar' }}
              </button>
              <button class="btn btn-outline-brass btn-sm" @click="showLogin = false">Cancelar</button>
            </div>
          </div>
          <div v-if="loginError" class="small mt-2" style="color:#f2a39a;">{{ loginError }}</div>
          <div class="small mt-2" style="color: var(--muted);">Inicia sesión para ver tu colección personal.</div>
        </div>
      </div>
    </header>

    <main class="container-fluid px-3 px-md-4 py-3">
      <template v-if="!user">
        <section class="panel-dark p-4 p-md-5 text-center">
          <div style="font-size:2.2rem; color: var(--brass);"><i class="bi bi-vinyl-fill"></i></div>
          <h2 class="h5 mt-3 mb-2" style="color: var(--paper);">Mi colección</h2>
          <p class="mb-3" style="color: var(--muted); max-width: 560px; margin-left:auto; margin-right:auto;">
            Inicia sesión para ver tu colección de discos. Cada cuenta ve su propia colección.
          </p>
          <button class="btn btn-brass" @click="showLogin = true">
            <i class="bi bi-person me-1"></i>Entrar
          </button>
        </section>
      </template>

      <template v-else>
        <section class="panel-dark p-3 mb-3">
          <div class="row g-2 align-items-end">
            <div class="col-12 col-md-4">
              <label class="filter-label mb-1">Buscar</label>
              <input v-model="q" type="search" class="form-control" placeholder="Álbum, artista, código..." />
            </div>
            <div class="col-6 col-md-2">
              <label class="filter-label mb-1">Formato</label>
              <select v-model="formatFilter" class="form-select">
                <option>Todos</option>
                <option v-for="f in formats" :key="f" :value="f">{{ f }}</option>
              </select>
            </div>
            <div class="col-6 col-md-3">
              <label class="filter-label mb-1">Género</label>
              <select v-model="genreFilter" class="form-select">
                <option>Todos</option>
                <option v-for="g in genres" :key="g" :value="g">{{ g }}</option>
              </select>
            </div>
            <div class="col-8 col-md-2">
              <label class="filter-label mb-1">Artista</label>
              <select v-model="artistFilter" class="form-select">
                <option>Todos</option>
                <option v-for="a in artists" :key="a" :value="a">{{ a }}</option>
              </select>
            </div>
            <div class="col-4 col-md-1 d-grid">
              <button class="btn btn-outline-brass" @click="clearFilters" title="Limpiar filtros"><i class="bi bi-x-circle"></i></button>
            </div>
          </div>
          <div class="d-flex justify-content-between align-items-center mt-2 gap-2 flex-wrap">
            <div class="small" style="color: var(--muted);">
              <span class="d-inline d-sm-none"><i class="bi bi-vinyl me-1"></i>{{ stats.shown }} / {{ stats.total }}</span>
              Pellizca para abrir o cerrar la colección. Desliza para recorrerla. Toca una carátula para ver su ficha.
            </div>
            <div class="small" style="color: var(--muted);">
              <i class="bi bi-check2-circle" style="color:#7fb06a;"></i> {{ user.email }}
            </div>
          </div>
        </section>

        <section class="panel-dark p-2 p-md-3">
          <div v-if="loading" class="empty-state">
            <div class="spinner-border" style="color: var(--brass);" role="status"></div>
            <p class="mt-3 mb-0">Cargando tu colección...</p>
          </div>

          <div v-else-if="error" class="empty-state">
            <i class="bi bi-exclamation-triangle"></i>
            <p class="mb-2">{{ error }}</p>
            <button class="btn btn-outline-brass btn-sm" @click="loadActive()">Reintentar</button>
          </div>

          <div v-else-if="!filtered.length" class="empty-state">
            <i class="bi bi-search"></i>
            <p class="mb-0">No hay discos que coincidan con los filtros.</p>
          </div>

          <AlbumGallery3D
            v-else
            :items="filtered"
            @select="onSelectAlbum"
          />
        </section>

        <p class="small mt-3 mb-0" style="color: var(--muted);">
          Selecciona un disco para editar su ficha o registrar una reproducción. En Gestionar puedes agregar discos y organizar colecciones.
        </p>
      </template>
    </main>

    <AlbumDetails :item="selected" @close="closeDetail" />
  </div>
</template>
