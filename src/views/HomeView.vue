<script setup>
import { onMounted, onBeforeUnmount, nextTick, ref, computed, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useAuthStore } from '@/stores/auth'
import { pageSizes, presentCatalog } from '@/services/preferences'
import { CATALOG_TTL_MS, useLpStore } from '@/stores/lp'
import { useCollectionStore } from '@/stores/collections'
import { useRouter, onBeforeRouteLeave } from 'vue-router'
import { auth } from '@/services/firebase'
import { catalogText, normalizeSearch, searchPredicate } from '@/services/catalogSearch'
import refreshIcon from 'bootstrap-icons/icons/arrow-clockwise.svg'
import { locationCodeStyle } from '@/services/locationCodeStyle'
import headphonesIcon from 'bootstrap-icons/icons/headphones.svg'
import imagesIcon from 'bootstrap-icons/icons/images.svg'
import editIcon from 'bootstrap-icons/icons/pencil-square.svg'
import downloadIcon from 'bootstrap-icons/icons/download.svg'
import searchIcon from 'bootstrap-icons/icons/search.svg'
import clearIcon from 'bootstrap-icons/icons/x-lg.svg'
import slidersIcon from 'bootstrap-icons/icons/sliders.svg'
import compactIcon from 'bootstrap-icons/icons/view-list.svg'
import listIcon from 'bootstrap-icons/icons/list-ul.svg'
import gridIcon from 'bootstrap-icons/icons/grid.svg'
import vinylIcon from 'bootstrap-icons/icons/vinyl.svg'
import previousIcon from 'bootstrap-icons/icons/chevron-left.svg'
import nextIcon from 'bootstrap-icons/icons/chevron-right.svg'
import CatalogPhoto from '@/components/CatalogPhoto.vue'
import { clearPlayCounts } from '@/services/playCountService'
import PlayCount from '@/components/PlayCount.vue'

const iconStyle = src => ({ '--icon': `url(${JSON.stringify(src)})` })

const views = [
  { key: 'compact', label: 'Lista compacta', icon: compactIcon },
  { key: 'list', label: 'Lista detallada', icon: listIcon },
  { key: 'cover', label: 'Portadas', icon: gridIcon },
  { key: 'sideA', label: 'Lado A', icon: vinylIcon },
]

const diskTags = (lp) => ['number', 'format', 'rpm', 'locationCode']
  .filter(key => !compact.value || key !== 'locationCode')
  .map(key => ({
    key,
    value: String(lp[key] ?? '').trim(),
    style: key === 'locationCode' ? locationCodeStyle(lp.locationColor) : undefined,
  }))
  .filter(tag => tag.value)

const lpStore = useLpStore()
const uid = auth.currentUser?.uid
const session = useAuthStore()
const preferences = computed(() => session.preferences)
const items = computed(() => lpStore.catalogUid === uid ? presentCatalog(lpStore.catalog, preferences.value) : [])
const catalogDefaults = computed(() => {
  const { view, pageSize, sortBy, showShared } = preferences.value
  return JSON.stringify([view, pageSize, sortBy, showShared])
})
const loading = ref(false)
const loadError = ref('')
const searchInput = ref(null)
const catalogPage = ref(null)
const collectionStore = useCollectionStore()
const { items: collectionItems, loading: collectionsLoading } = storeToRefs(collectionStore)

const term = ref('')
const searchMode = ref('lps')
const router = useRouter()
const showImageModal = ref(false)
const modalImageSrc = ref('')
const modalLabel = ref('')
const pageSize = ref(preferences.value.pageSize)
const currentPage = ref(1)
const viewMode = ref(preferences.value.view)
const compact = computed(() => viewMode.value === 'compact')
const expandedRows = ref(new Set())
const showDetails = id => !compact.value || expandedRows.value.has(id)
const compactCover = lp => lp.coverFrontUrl || lp.coverImageUrl || lp.sideAUrl
const toggleRow = id => {
  if (expandedRows.value.has(id)) expandedRows.value.delete(id)
  else expandedRows.value.add(id)
}

const showLpModal = ref(false)
const selectedLp = ref(null)
const selectedGenre = ref('Todos')
const selectedSubgenre = ref('Todos')
const filtersOpen = ref(false)
const activeFilters = computed(() =>
  [selectedGenre.value, selectedSubgenre.value].filter(value => value !== 'Todos').length
)
const resetFilters = () => {
  selectedGenre.value = 'Todos'
  selectedSubgenre.value = 'Todos'
}
const openSections = ref(new Set())
const toggleSection = (id) => {
  if (openSections.value.has(id)) openSections.value.delete(id)
  else openSections.value.add(id)
}
const diskSections = (lp) => {
  const sections = [{ key: 'technical', label: 'Información técnica' }]
  if (Array.isArray(lp.tracks) && lp.tracks.length) {
    sections.push({ key: 'songs', label: `${lp.tracks.length} ${lp.tracks.length === 1 ? 'canción' : 'canciones'}` })
  }
  if (String(lp.notes ?? '').trim()) sections.push({ key: 'notes', label: 'Notas' })
  return sections
}

const expandedMoreImages = ref({})
const countRevision = ref(0)
const exportingCsv = ref(false)
const STORAGE_KEY = 'homeViewSearchState:v1'
const STORAGE_TTL_MS = 6 * 60 * 60 * 1000
const collectionModalOpen = ref(false)
const collectionError = ref('')
const editingCollection = ref(null)
const collectionDraft = ref({
  name: '',
  expectedCount: '',
  notes: '',
})

const saveSearchState = (position = {}) => {
  if (!uid || auth.currentUser?.uid !== uid) return
  const payload = {
    uid, ts: Date.now(), term: term.value, defaults: catalogDefaults.value,
    selectedGenre: selectedGenre.value, selectedSubgenre: selectedSubgenre.value,
    pageSize: pageSize.value, currentPage: currentPage.value,
    viewMode: viewMode.value, searchMode: searchMode.value, filtersOpen: filtersOpen.value,
    expandedRows: [...expandedRows.value], openSections: [...openSections.value],
    expandedImages: Object.keys(expandedMoreImages.value).filter(id => expandedMoreImages.value[id]),
    ...position,
  }
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // The catalog remains usable when browser storage is unavailable.
  }
}

const restoreSearchState = () => {
  try {
    const data = JSON.parse(sessionStorage.getItem(STORAGE_KEY))
    if (data?.uid !== uid || !data.ts || Date.now() - data.ts > STORAGE_TTL_MS) return
    if (data.defaults !== catalogDefaults.value) return
    term.value = data.term || ''
    selectedGenre.value = data.selectedGenre || 'Todos'
    selectedSubgenre.value = data.selectedSubgenre || 'Todos'
    pageSize.value = pageSizes.includes(data.pageSize) ? data.pageSize : preferences.value.pageSize
    currentPage.value = data.currentPage || 1
    viewMode.value = views.some(v => v.key === data.viewMode) ? data.viewMode : preferences.value.view
    searchMode.value = data.searchMode === 'collections' ? 'collections' : 'lps'
    filtersOpen.value = Boolean(data.filtersOpen)
    expandedRows.value = new Set(data.expandedRows || [])
    openSections.value = new Set(data.openSections || [])
    return data
  } catch {
    return null
  }
}

const saved = restoreSearchState()
const rememberPosition = (id) => {
  const rows = Array.from(catalogPage.value?.querySelectorAll('[data-lp-id]') || [])
  const anchor = rows.find(row => row.dataset.lpId === id)
    || rows.find(row => row.getBoundingClientRect().bottom > 80)
  saveSearchState({
    scrollY: window.scrollY,
    anchor: anchor?.dataset.lpId,
    offset: anchor?.getBoundingClientRect().top,
  })
}
const rememberPage = () => rememberPosition()
onBeforeRouteLeave(to => rememberPosition(to.params.id))
onBeforeUnmount(() => window.removeEventListener('pagehide', rememberPage))

const loadCatalog = async (force = false) => {
  loading.value = true
  loadError.value = ''
  try {
    const stale = lpStore.catalogUid !== uid || Date.now() - lpStore.catalogLoadedAt >= CATALOG_TTL_MS
    await Promise.all([
      (force || stale) && lpStore.fetchAccessibleLps(),
      (force || stale || !collectionItems.value.length) && collectionStore.fetchAll(),
    ])
    if (!catalogPage.value) return
    if (force) {
      clearPlayCounts()
      countRevision.value++
    } else {
      for (const id of saved?.expandedImages || []) expandedMoreImages.value[id] = true
    }
    const index = !force && saved?.anchor && searchMode.value === 'lps'
      ? filteredItems.value.findIndex(lp => lp.id === saved.anchor) : -1
    setPage(index >= 0 ? Math.floor(index / pageSize.value) + 1 : currentPage.value)
  } catch {
    loadError.value = 'No se pudo actualizar el catálogo. Intenta sincronizar de nuevo.'
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  window.addEventListener('pagehide', rememberPage)
  await loadCatalog()
  if (!saved?.scrollY || !catalogPage.value) return
  await nextTick()
  requestAnimationFrame(() => {
    if (!catalogPage.value) return
    const row = Array.from(catalogPage.value.querySelectorAll('[data-lp-id]'))
      .find(node => node.dataset.lpId === saved.anchor)
    const top = row ? window.scrollY + row.getBoundingClientRect().top - saved.offset : saved.scrollY
    window.scrollTo(0, top)
  })
})

const handleSearch = () => {
  currentPage.value = 1
  searchInput.value?.blur()
}

const clearSearch = () => {
  term.value = ''
  searchInput.value?.focus()
}

const formatDate = (value) => {
  if (!value) return '—'
  if (typeof value.toDate === 'function') return value.toDate().toLocaleDateString('es-CO')
  return typeof value === 'string' ? value : '—'
}

const goToEdit = (id) => {
  router.push({ name: 'lp-edit', params: { id } })
}

const formatCsvDate = (value) => {
  if (!value) return ''
  if (typeof value.toDate === 'function') return value.toDate().toISOString()
  return typeof value === 'string' ? value : ''
}

const escapeCsvValue = (value) => {
  const text = value == null ? '' : String(value)
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`
  }
  return text
}

const downloadCatalogCsv = async () => {
  exportingCsv.value = true
  try {
    const catalog = await lpStore.fetchAccessibleLps()
    const headers = [
      'id',
      'artist',
      'album',
      'catalogNumber',
      'label',
      'country',
      'year',
      'format',
      'edition',
      'rpm',
      'vinylColor',
      'weight',
      'genre',
      'subgenre',
      'informationSource',
      'originalId',
      'recordState',
      'coverState',
      'locationCode',
      'locationColor',
      'barcode',
      'matrixRunout',
      'collectionId',
      'collectionName',
      'collectionDiscNumber',
      'collectionSideInfo',
      'coverFrontUrl',
      'coverBackUrl',
      'sideAUrl',
      'sideBUrl',
      'innerSleeveUrl',
      'extraImages',
      'tracks',
      'notes',
      'fingerprint',
      'createdAt',
      'updatedAt',
    ]
    const rows = catalog.map((lp) =>
      [
        lp.id,
        lp.artist,
        lp.album,
        lp.catalogNumber,
        lp.label,
        lp.country,
        lp.year,
        lp.format,
        lp.edition,
        lp.rpm,
        lp.vinylColor,
        lp.weight,
        lp.genre,
        lp.subgenre,
        lp.informationSource,
        lp.originalId,
        lp.recordState,
        lp.coverState,
        lp.locationCode,
        lp.locationColor,
        lp.barcode,
        lp.matrixRunout,
        lp.collectionId,
        lp.collectionName,
        lp.collectionDiscNumber,
        lp.collectionSideInfo,
        lp.coverFrontUrl || lp.coverImageUrl,
        lp.coverBackUrl,
        lp.sideAUrl,
        lp.sideBUrl,
        lp.innerSleeveUrl,
        JSON.stringify(lp.extraImages || []),
        JSON.stringify(lp.tracks || []),
        lp.notes,
        lp.fingerprint,
        formatCsvDate(lp.createdAt),
        formatCsvDate(lp.updatedAt),
      ].map(escapeCsvValue)
    )
    const csv = [headers.map(escapeCsvValue).join(','), ...rows.map((row) => row.join(','))].join('\n')
    const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    const dateStamp = new Date().toISOString().slice(0, 10)
    link.href = url
    link.download = `catalogo-lps-${dateStamp}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  } finally {
    exportingCsv.value = false
  }
}

const collectionMap = computed(
  () => new Map(collectionItems.value.map((collection) => [collection.id, collection]))
)

const searchIndex = computed(() => {
  const collections = collectionMap.value
  return items.value.map(lp => catalogText(lp, collections.get(lp.collectionId)?.name))
})
const matchesSearch = computed(() => searchPredicate(term.value))
const filteredItems = computed(() => {
  const indexText = term.value.trim() ? searchIndex.value : null
  const matches = matchesSearch.value
  return items.value.filter((lp, index) => {
    const g = lp.genre || 'Sin género'
    const sg = lp.subgenre || 'Sin subgénero'
    const genreOk = selectedGenre.value === 'Todos' || g === selectedGenre.value
    const subOk = selectedSubgenre.value === 'Todos' || sg === selectedSubgenre.value
    return genreOk && subOk && (!indexText || matches(indexText[index]))
  })
})
const totalPages = computed(() => Math.max(1, Math.ceil(filteredItems.value.length / pageSize.value)))
const paginatedItems = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value
  return filteredItems.value.slice(start, start + pageSize.value)
})
const displayItems = computed(() => paginatedItems.value)
const setPage = (page) => {
  const safePage = Math.min(Math.max(page, 1), totalPages.value)
  currentPage.value = safePage
}
const changePageSize = (size) => {
  pageSize.value = size
  currentPage.value = 1
}

const openImageModal = (url, label) => {
  modalImageSrc.value = url
  modalLabel.value = label
  showImageModal.value = true
}

const closeImageModal = () => {
  showImageModal.value = false
  modalImageSrc.value = ''
  modalLabel.value = ''
}

const setViewMode = (mode) => {
  viewMode.value = mode
}

const buildAdditionalImages = (lp) => {
  const base = [
    { label: 'Contraportada', url: lp?.coverBackUrl || '' },
    { label: 'Lado B', url: lp?.sideBUrl || '' },
    { label: 'Carátula interna', url: lp?.innerSleeveUrl || '' },
  ].filter((img) => img.url)
  const extras = Array.isArray(lp?.extraImages)
    ? lp.extraImages
        .map((img, index) => ({
          label: img?.name || `Imagen extra ${index + 1}`,
          url: img?.url || '',
        }))
        .filter((img) => img.url)
    : []
  return [...base, ...extras]
}

const additionalImages = computed(() => {
  const images = new Map()
  for (const lp of paginatedItems.value) {
    if (expandedMoreImages.value[lp.id]) images.set(lp.id, buildAdditionalImages(lp))
  }
  return images
})

const toggleMoreImages = (id) => {
  const expanded = showDetails(id) && expandedMoreImages.value[id]
  if (compact.value) expandedRows.value.add(id)
  expandedMoreImages.value[id] = !expanded
}

watch(catalogDefaults, () => {
  viewMode.value = preferences.value.view
  pageSize.value = preferences.value.pageSize
  currentPage.value = 1
})

watch([term, selectedGenre, selectedSubgenre, searchMode], () => {
  currentPage.value = 1
})
watch(totalPages, pages => {
  if (!loading.value && currentPage.value > pages) setPage(pages)
})

const openLpModal = (lp) => {
  selectedLp.value = lp
  showLpModal.value = true
}

const closeLpModal = () => {
  selectedLp.value = null
  showLpModal.value = false
}

const lpImages = computed(() => {
  if (!selectedLp.value) return []
  return [
    { label: 'Portada', url: selectedLp.value.coverFrontUrl || selectedLp.value.coverImageUrl },
    { label: 'Contraportada', url: selectedLp.value.coverBackUrl },
    { label: 'Carátula interna', url: selectedLp.value.innerSleeveUrl },
    { label: 'Lado A', url: selectedLp.value.sideAUrl },
    { label: 'Lado B', url: selectedLp.value.sideBUrl },
  ].filter((img) => img.url)
})

const genreOptions = computed(() => {
  const set = new Set(items.value.map((lp) => lp.genre || 'Sin género'))
  return Array.from(set).filter((g) => g !== 'Sin género')
})
const subgenreOptions = computed(() => {
  const set = new Set(items.value.map((lp) => lp.subgenre || 'Sin subgénero'))
  return Array.from(set).filter((g) => g !== 'Sin subgénero')
})

const collectionLpsMap = computed(() => {
  const map = new Map()
  items.value.forEach((lp) => {
    if (!lp.collectionId) return
    if (!map.has(lp.collectionId)) map.set(lp.collectionId, [])
    map.get(lp.collectionId).push(lp)
  })
  map.forEach((list) => {
    list.sort((a, b) => {
      const aNum = Number(a.collectionDiscNumber)
      const bNum = Number(b.collectionDiscNumber)
      const aHasNum = !Number.isNaN(aNum)
      const bHasNum = !Number.isNaN(bNum)
      if (aHasNum && bHasNum && aNum !== bNum) return aNum - bNum
      return (a.album || '').localeCompare(b.album || '')
    })
  })
  return map
})

const filteredCollections = computed(() => {
  const list = collectionItems.value
  if (!term.value.trim()) return list
  return list.filter(c => matchesSearch.value(normalizeSearch(c.name)))
})

const collectionStats = computed(() =>
  filteredCollections.value.map((collection) => {
    const owned = collectionLpsMap.value.get(collection.id) || []
    const expected = Number(collection.expectedCount) || 0
    const missing = expected ? Math.max(expected - owned.length, 0) : null
    return {
      ...collection,
      ownedCount: owned.length,
      missingCount: missing,
      lps: owned,
    }
  })
)

const openCollectionModal = (collection = null) => {
  editingCollection.value = collection
  collectionDraft.value = {
    name: collection?.name || '',
    expectedCount: collection?.expectedCount ?? '',
    notes: collection?.notes || '',
  }
  collectionError.value = ''
  collectionModalOpen.value = true
}

const closeCollectionModal = () => {
  collectionModalOpen.value = false
  editingCollection.value = null
  collectionError.value = ''
}

const saveCollection = async () => {
  collectionError.value = ''
  try {
    if (editingCollection.value) {
      await collectionStore.update(
        editingCollection.value.id,
        {
          name: collectionDraft.value.name,
          expectedCount: collectionDraft.value.expectedCount,
          notes: collectionDraft.value.notes,
        },
        { syncLpNames: true }
      )
    } else {
      await collectionStore.create({
        name: collectionDraft.value.name,
        expectedCount: collectionDraft.value.expectedCount,
        notes: collectionDraft.value.notes,
      })
    }
    closeCollectionModal()
  } catch (err) {
    collectionError.value = err.message || 'No se pudo guardar la colección.'
  }
}

</script>

<template>
  <main ref="catalogPage" class="page">
    <header class="page__header">
      <div class="header__intro">
        <div>
          <h1>LPs disponibles</h1>
          <p class="muted">Consulta y organiza tu colección.</p>
        </div>
        <div class="catalog-actions">
          <button type="button" class="tool" :style="iconStyle(refreshIcon)" aria-label="Sincronizar catálogo"
            :disabled="loading" @click="loadCatalog(true)"></button>
          <button type="button" class="tool" :style="iconStyle(downloadIcon)"
            :aria-label="exportingCsv ? 'Descargando CSV…' : 'Descargar catálogo en CSV'"
            :disabled="exportingCsv || loading || loadError !== ''" @click="downloadCatalogCsv"></button>
        </div>
      </div>

      <p v-if="loadError" class="error-inline" role="alert">{{ loadError }}</p>
      <form class="catalog-search" role="search" @submit.prevent="handleSearch">
        <div class="search-box">
          <select v-model="searchMode" aria-label="Buscar en">
            <option value="lps">LPs</option>
            <option value="collections">Colecciones</option>
          </select>
          <input id="artist" ref="searchInput" v-model="term" @keydown.esc.prevent="clearSearch" type="search" autocomplete="off"
            :aria-label="searchMode === 'collections' ? 'Buscar colección' : 'Buscar por artista, álbum, canción o compositor'"
            :placeholder="searchMode === 'collections' ? 'Buscar…' : 'Buscar en mi colección…'"
            :title="searchMode === 'collections' ? 'Buscar colección' : 'Buscar por artista, álbum, canción o compositor'"
          />
          <button v-if="term" type="button" class="tool" aria-label="Limpiar búsqueda"
            :style="iconStyle(clearIcon)" @click="clearSearch"></button>
          <button type="submit" class="tool" aria-label="Buscar" :style="iconStyle(searchIcon)"></button>
        </div>
        <button v-if="searchMode === 'lps'" class="tool filter-toggle" type="button"
          :style="iconStyle(slidersIcon)" :aria-expanded="filtersOpen" aria-controls="catalog-filters"
          :aria-label="activeFilters ? 'Filtros activos (' + activeFilters + ')' : 'Filtros'"
          @click="filtersOpen = !filtersOpen">
          <span>Filtros</span><b v-if="activeFilters">{{ activeFilters }}</b>
        </button>
        <div v-show="filtersOpen && searchMode === 'lps'" class="filter-panel" id="catalog-filters">
          <label>Género
            <select v-model="selectedGenre">
              <option>Todos</option>
              <option v-for="g in genreOptions" :key="g">{{ g }}</option>
            </select>
          </label>
          <label>Subgénero
            <select v-model="selectedSubgenre">
              <option>Todos</option>
              <option v-for="sg in subgenreOptions" :key="sg">{{ sg }}</option>
            </select>
          </label>
          <button type="button" class="ghost" :disabled="!activeFilters" @click="resetFilters">Limpiar filtros</button>
        </div>
      </form>

      <div class="catalog-tools">
        <span class="result-count" role="status">
          <template v-if="loading || (searchMode === 'collections' && collectionsLoading)">Cargando…</template>
          <template v-else-if="searchMode === 'collections'">{{ collectionStats.length }} {{ collectionStats.length === 1 ? 'colección' : 'colecciones' }}</template>
          <template v-else>{{ filteredItems.length }} {{ filteredItems.length === 1 ? 'disco' : 'discos' }}</template>
        </span>
        <button v-if="searchMode === 'collections'" type="button" class="ghost" @click="openCollectionModal()">
          Nueva colección
        </button>
        <template v-else>
          <div class="view-switch" role="group" aria-label="Vista">
            <button v-for="view in views" :key="view.key" type="button" class="tool"
              :aria-pressed="viewMode === view.key" :aria-label="view.label"
              :style="iconStyle(view.icon)" @click="setViewMode(view.key)"></button>
          </div>
          <nav class="page-nav" aria-label="Paginación del catálogo">
            <select :value="pageSize" aria-label="Discos por página" title="Discos por página"
              @change="changePageSize(Number($event.target.value))">
              <option v-for="size in pageSizes" :key="size" :value="size">{{ size }}</option>
            </select>
            <button type="button" class="tool" aria-label="Página anterior" :style="iconStyle(previousIcon)"
              :disabled="currentPage === 1" @click="setPage(currentPage - 1)"></button>
            <span>{{ currentPage }} / {{ totalPages }}</span>
            <button type="button" class="tool" aria-label="Página siguiente" :style="iconStyle(nextIcon)"
              :disabled="currentPage >= totalPages" @click="setPage(currentPage + 1)"></button>
          </nav>
        </template>
      </div>
    </header>

    <section v-if="searchMode === 'collections'" class="results">
      <div v-if="collectionsLoading" class="empty">
        <p>Cargando colecciones...</p>
      </div>
      <div v-else-if="!collectionStats.length" class="empty">
        <p>{{ term.trim() ? 'No hay colecciones que coincidan con la búsqueda.' : 'No hay colecciones para mostrar todavía.' }}</p>
      </div>
      <article v-else v-for="collection in collectionStats" :key="collection.id" :data-lp-id="collection.id" class="card">
        <header class="card__header">
          <div>
            <p class="eyebrow">Colección</p>
            <h2>{{ collection.name || 'Sin nombre' }}</h2>
            <p class="muted">
              {{ collection.ownedCount }} de {{ collection.expectedCount || '—' }} LPs
              <span v-if="collection.missingCount !== null"> · faltan {{ collection.missingCount }}</span>
            </p>
          </div>
          <div class="tags">
            <span class="tag">{{ collection.expectedCount || 'Sin total' }}</span>
            <span class="tag tag--location">En colección: {{ collection.ownedCount }}</span>
          </div>
          <button class="ghost" type="button" @click="openCollectionModal(collection)">Editar colección</button>
        </header>
        <div class="notes" v-if="collection.notes">
          <p class="eyebrow">Notas</p>
          <p>{{ collection.notes }}</p>
        </div>
        <div v-if="collection.lps.length" class="collection-lps">
          <p class="eyebrow">LPs en la colección ({{ collection.lps.length }})</p>
          <ol>
            <li v-for="lp in collection.lps" :key="lp.id">
              <strong>{{ lp.album || 'Álbum sin título' }}</strong>
              <span class="muted">— {{ lp.artist || 'Artista' }}</span>
              <span v-if="lp.collectionDiscNumber" class="tag">
                Disco {{ lp.collectionDiscNumber }}
              </span>
              <span v-if="lp.collectionSideInfo" class="tag">
                {{ lp.collectionSideInfo }}
              </span>
              <button class="ghost" type="button" @click="goToEdit(lp.id)">Editar LP</button>
            </li>
          </ol>
        </div>
        <p v-else class="muted">Sin LPs asociados todavía.</p>
      </article>
    </section>

    <section v-else-if="(viewMode === 'list' || compact) && paginatedItems.length"
      class="results" :class="{ 'compact-list': compact }">
      <article v-for="lp in paginatedItems" :key="lp.id" :data-lp-id="lp.id" class="card disk-card">
        <header class="card__header">
          <template v-if="compact">
            <button type="button" class="row-toggle" :aria-expanded="showDetails(lp.id)"
              @click="toggleRow(lp.id)">
              <CatalogPhoto v-if="compactCover(lp)" class="row-cover" :src="compactCover(lp)" alt="" />
              <span v-else class="row-cover no-cover" :style="iconStyle(vinylIcon)" aria-hidden="true"></span>
              <span class="row-title">
                <strong>{{ lp.album || 'Álbum sin título' }}</strong>
                <span class="muted">{{ lp.artist || 'Artista no definido' }}<template v-if="lp.label"> · {{ lp.label }}</template></span>
              </span>
            </button>
            <div class="row-info">
              <span class="muted">{{ lp.year }}</span>
              <span v-if="String(lp.locationCode ?? '').trim()" class="tag tag--location"
                :style="locationCodeStyle(lp.locationColor)">{{ lp.locationCode }}</span>
            </div>
          </template>
          <p v-else class="eyebrow">{{ lp.label || '—' }} · {{ lp.catalogNumber || 'Sin catálogo' }}</p>
          <div class="inline-actions">
            <button type="button" aria-label="Escuchar y grabar" :style="iconStyle(headphonesIcon)"
              @click="router.push({ name: 'listen', params: { id: lp.id } })"></button>
            <button type="button" :style="iconStyle(imagesIcon)"
              :aria-label="showDetails(lp.id) && expandedMoreImages[lp.id] ? 'Ocultar más imágenes' : 'Ver más imágenes'"
              :aria-expanded="showDetails(lp.id) && Boolean(expandedMoreImages[lp.id])" @click="toggleMoreImages(lp.id)"></button>
            <button type="button" aria-label="Editar" :style="iconStyle(editIcon)" @click="goToEdit(lp.id)"></button>
          </div>
          <div v-if="showDetails(lp.id)" class="disk-title">
            <p v-if="compact" class="muted">{{ lp.country || 'País no indicado' }} · {{ lp.catalogNumber || 'Sin catálogo' }}</p>
            <h2 v-if="!compact">{{ lp.album || 'Álbum sin título' }}</h2>
            <p v-if="!compact" class="muted">
              {{ lp.artist || 'Artista no definido' }} ·
              {{ lp.country || 'País no indicado' }}
              <span v-if="lp.year"> · {{ lp.year }}</span>
            </p>
            <p v-if="lp.collectionId" class="muted small">
              Colección: {{ collectionMap.get(lp.collectionId)?.name || lp.collectionName || '—' }}
              <span v-if="lp.collectionDiscNumber"> · Disco {{ lp.collectionDiscNumber }}</span>
              <span v-if="lp.collectionSideInfo"> · {{ lp.collectionSideInfo }}</span>
            </p>
          </div>
          <div v-if="showDetails(lp.id)" class="tags disk-tags">
            <span
              v-for="tag in diskTags(lp)"
              :key="tag.key"
              class="tag"
              :class="{ 'tag--location': tag.key === 'locationCode' }"
              :style="tag.style"
            >{{ tag.value }}</span>
          </div>
        </header>

        <div v-if="showDetails(lp.id)" class="disk-body">
          <div class="disk-summary">
            <div class="thumbs thumbs--primary" v-if="lp.coverFrontUrl || lp.coverImageUrl || lp.sideAUrl">
              <button v-if="lp.coverFrontUrl || lp.coverImageUrl" type="button" class="thumb" @click="openImageModal(lp.coverFrontUrl || lp.coverImageUrl, 'Portada')">
                <CatalogPhoto :src="lp.coverFrontUrl || lp.coverImageUrl" alt="Portada" />
                <p class="eyebrow">Portada</p>
              </button>
              <button v-if="lp.sideAUrl" type="button" class="thumb" @click="openImageModal(lp.sideAUrl, 'Lado A')">
                <CatalogPhoto :src="lp.sideAUrl" alt="Lado A" />
                <p class="eyebrow">Lado A</p>
              </button>
            </div>
            <div class="meta">
              <p><strong>Edición:</strong> {{ lp.edition || '—' }}</p>
              <p><strong>Estado tapa:</strong> {{ lp.coverState || '—' }}</p>
              <p><strong>Estado disco:</strong> {{ lp.recordState || '—' }}</p>
              <p><PlayCount defer :key="countRevision" :lp-id="lp.id" /></p>
            </div>
          </div>
          <div v-if="expandedMoreImages[lp.id]" class="thumbs thumbs--extra">
            <button
              v-for="img in additionalImages.get(lp.id)"
              :key="`${lp.id}-${img.label}-${img.url}`"
              type="button"
              class="thumb"
              @click="openImageModal(img.url, img.label)"
            >
              <CatalogPhoto :src="img.url" :alt="img.label" />
              <p class="eyebrow">{{ img.label }}</p>
            </button>
            <p v-if="!additionalImages.get(lp.id).length" class="muted">
              No hay más imágenes en este LP.
            </p>
          </div>
          <div class="section-toggles">
            <button v-for="section in diskSections(lp)" :key="section.key" type="button"
              :aria-controls="`${section.key}-${lp.id}`"
              :aria-expanded="openSections.has(`${section.key}-${lp.id}`)"
              @click="toggleSection(`${section.key}-${lp.id}`)">
              {{ section.label }}
            </button>
          </div>
          <section v-if="openSections.has(`technical-${lp.id}`)" :id="`technical-${lp.id}`" class="disk-panel">
            <h3>Información técnica</h3>
            <div class="technical-fields">
              <p><strong>Fuente:</strong> {{ lp.informationSource || '—' }}</p>
              <p><strong>Creado:</strong> {{ formatDate(lp.createdAt) }}</p>
              <p><strong>Código de barras / UPC:</strong> {{ lp.barcode || '—' }}</p>
              <p><strong>Matrix / Runout:</strong> {{ lp.matrixRunout || '—' }}</p>
            </div>
          </section>
          <section v-if="openSections.has(`songs-${lp.id}`) && lp.tracks?.length" :id="`songs-${lp.id}`" class="disk-panel tracks">
            <h3>Canciones</h3>
            <ol>
              <li v-for="(track, index) in lp.tracks" :key="`${track.side}-${track.number}-${index}`">
                <span class="track-meta">{{ track.side || '—' }} · {{ track.number }}</span>
                <div>
                  <strong>{{ track.title || 'Título desconocido' }}</strong>
                  <p v-if="track.composer" class="muted">Comp: {{ track.composer }}</p>
                  <p v-if="track.trackNotes" class="track-notes">{{ track.trackNotes }}</p>
                </div>
                <span class="muted">{{ track.duration }}</span>
              </li>
            </ol>
          </section>
          <section v-if="openSections.has(`notes-${lp.id}`) && lp.notes" :id="`notes-${lp.id}`" class="disk-panel">
            <h3>Notas</h3>
            <p class="disk-notes">{{ lp.notes }}</p>
          </section>
        </div>
      </article>
    </section>

    <section v-else-if="(viewMode === 'cover' || viewMode === 'sideA') && displayItems.length">
      <div class="gallery">
        <article v-for="lp in displayItems" :key="lp.id" :data-lp-id="lp.id" class="gallery-card" @click="openLpModal(lp)">
          <div class="gallery-thumb">
            <CatalogPhoto
              :src="viewMode === 'cover' ? lp.coverFrontUrl || lp.coverImageUrl : lp.sideAUrl"
              :alt="lp.album || 'LP'"
            />
          </div>
          <h3>{{ lp.album || 'Álbum sin título' }}</h3>
          <p class="muted">{{ lp.artist || 'Artista no definido' }}</p>
        </article>
      </div>
    </section>

    <div v-else class="empty">
      <p v-if="loading">Cargando colección...</p>
      <template v-else-if="term.trim() || activeFilters">
        <p>No hay discos que coincidan con tu búsqueda y los filtros actuales.</p>
        <button type="button" class="ghost" @click="resetFilters(); clearSearch()">Ver todos los discos</button>
      </template>
      <p v-else>No hay LPs para mostrar todavía.</p>
    </div>
    <div v-if="showLpModal && selectedLp" class="modal-backdrop" @click.self="closeLpModal">
      <div class="modal modal--lp">
        <div class="modal__header">
          <div>
            <p class="eyebrow">{{ selectedLp.label || '—' }} · {{ selectedLp.catalogNumber || 'Sin catálogo' }}</p>
            <h3>{{ selectedLp.album || 'Álbum sin título' }}</h3>
            <p class="muted">{{ selectedLp.artist || 'Artista no definido' }}</p>
          </div>
          <button class="ghost danger" type="button" @click="closeLpModal">Cerrar</button>
        </div>
        <div class="modal__body">
          <div class="modal-meta">
            <p><strong>País:</strong> {{ selectedLp.country || '—' }}</p>
            <p><strong>Año:</strong> {{ selectedLp.year || '—' }}</p>
            <p><strong>Formato:</strong> {{ selectedLp.format || 'Sin formato' }}</p>
            <p><strong>Ubicación:</strong> {{ selectedLp.locationCode || '—' }}</p>
            <p v-if="selectedLp.locationColor"><strong>Color de ubicación:</strong> <span class="swatch" :style="{ backgroundColor: selectedLp.locationColor }"></span> {{ selectedLp.locationColor }}</p>
            <p><PlayCount defer :key="countRevision" :lp-id="selectedLp.id" /></p>
          </div>
          <div class="modal-images" v-if="lpImages.length">
            <article v-for="img in lpImages" :key="img.label" class="modal-img">
              <CatalogPhoto :src="img.url" :alt="img.label" />
              <p class="eyebrow">{{ img.label }}</p>
            </article>
          </div>
          <div v-if="Array.isArray(selectedLp.tracks) && selectedLp.tracks.length" class="modal-tracks">
            <p class="eyebrow">Tracks ({{ selectedLp.tracks.length }})</p>
            <ol>
              <li v-for="track in selectedLp.tracks" :key="`${track.side}-${track.number}-${track.title}`">
                <strong>{{ track.side || '—' }}</strong> · {{ track.number }} — {{ track.title }}
                <span class="muted">{{ track.composer }}</span>
              </li>
            </ol>
          </div>
          <div v-if="selectedLp.notes" class="notes">
            <p class="eyebrow">Notas</p>
            <p>{{ selectedLp.notes }}</p>
          </div>
        </div>
      </div>
    </div>
    <div v-if="collectionModalOpen" class="modal-backdrop" @click.self="closeCollectionModal">
      <div class="modal">
        <div class="modal__header">
          <h3>{{ editingCollection ? 'Editar colección' : 'Nueva colección' }}</h3>
          <button class="ghost danger" type="button" @click="closeCollectionModal">Cerrar</button>
        </div>
        <div class="modal__body">
          <label>
            <span>Nombre</span>
            <input v-model="collectionDraft.name" type="text" placeholder="Ej: Grandes Compositores" />
          </label>
          <label>
            <span>Cantidad total estimada</span>
            <input v-model="collectionDraft.expectedCount" type="number" min="0" placeholder="Ej: 100" />
          </label>
          <label>
            <span>Notas</span>
            <textarea v-model="collectionDraft.notes" rows="2" placeholder="Notas opcionales" />
          </label>
          <p v-if="collectionError" class="alert error inline">{{ collectionError }}</p>
          <div class="header__actions">
            <button type="button" class="ghost" @click="closeCollectionModal">Cancelar</button>
            <button type="button" @click="saveCollection">
              {{ editingCollection ? 'Guardar cambios' : 'Crear colección' }}
            </button>
          </div>
        </div>
      </div>
    </div>
    <div v-if="showImageModal" class="modal-backdrop" @click.self="closeImageModal">
      <div class="modal modal--image">
        <div class="modal__header">
          <h3>{{ modalLabel }}</h3>
          <button class="ghost danger" type="button" @click="closeImageModal">Cerrar</button>
        </div>
        <div class="modal__body">
          <img :src="modalImageSrc" :alt="modalLabel" class="modal-image" />
        </div>
      </div>
    </div>
  </main>
</template>

<style scoped>
.swatch {
  display: inline-block;
  width: 1em;
  height: 1em;
  vertical-align: middle;
  border-radius: 50%;
  border: 1px solid #94a3b8;
}
.page {
  max-width: 1080px;
  margin: 0 auto;
  padding: var(--heading-space) 1.5rem 4rem;
}
.page__header {
  display: grid;
  gap: .75rem;
  margin-bottom: 1rem;
}
.catalog-actions, .header__intro, .catalog-tools, .page-nav, .view-switch, .search-box {
  display: flex;
  align-items: center;
}
.header__intro, .catalog-tools {
  justify-content: space-between;
  gap: .75rem;
}
.header__actions {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  align-items: center;
}
.eyebrow {
  letter-spacing: 0.04em;
  text-transform: uppercase;
  font-size: 0.8rem;
  color: var(--muted, #6b7280);
  margin: 0 0 0.25rem;
}
h1 {
  margin: 0;
  font-size: 2rem;
}
h2 {
  margin: 0.15rem 0 0.35rem;
  font-size: 1.4rem;
}
.muted {
  margin: 0;
  color: var(--muted, #6b7280);
}
button {
  border: 1px solid #0ea5e9;
  background: var(--action-bg, #0ea5e9);
  color: #fff;
  border-radius: 10px;
  padding: 0.65rem 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
button:hover {
  transform: translateY(-1px);
  box-shadow: 0 10px 20px rgba(14, 165, 233, 0.2);
}
.ghost {
  background: transparent;
  color: var(--brass, #0ea5e9);
  border: 1px solid var(--blue-border, #cfeefd);
}
.page__header .tool {
  display: inline-flex;
  position: relative;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 40px;
  height: 40px;
  padding: 0;
  color: var(--brass, #0369a1);
  background: transparent;
  border: 0;
  box-shadow: none;
  transform: none;
}
.tool::before {
  content: '';
  width: 19px;
  height: 19px;
  background: currentColor;
  -webkit-mask: var(--icon) center / contain no-repeat;
  mask: var(--icon) center / contain no-repeat;
}
.page__header button:disabled {
  opacity: .45;
  cursor: default;
  box-shadow: none;
  transform: none;
}
.page__header .tool:enabled:hover {
  background: var(--tint, #e0f2fe);
}
.page__header .tool:is([aria-pressed="true"], [aria-expanded="true"]) {
  color: white;
  background: var(--action-bg, #0369a1);
}
.page__header :is(button, select):focus-visible {
  outline: 2px solid var(--brass, #0369a1);
  outline-offset: 2px;
}
.tool:not(.filter-toggle):enabled:is(:hover, :focus-visible)::after {
  content: attr(aria-label);
  position: absolute;
  z-index: 3;
  top: calc(100% + 6px);
  right: 0;
  pointer-events: none;
  white-space: nowrap;
  background: var(--paper, #0f172a);
  color: var(--page-bg, white);
  padding: .4rem .7rem;
  border-radius: 7px;
  font-size: .875rem;
}
.catalog-search {
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  gap: .5rem;
}
.search-box, .page__header select, .page__header .filter-toggle, .view-switch {
  border: 1px solid var(--input-border, #d1d5db);
  background: var(--input-bg, white);
  border-radius: 12px;
}
.search-box {
  flex: 1;
  min-width: 0;
  padding: 2px;
}
.search-box:focus-within {
  border-color: var(--brass, #0369a1);
  box-shadow: 0 0 0 3px rgb(14 165 233 / 15%);
}
.page__header select {
  color: inherit;
  font: inherit;
  padding: .45rem;
  cursor: pointer;
}
.search-box select {
  font-size: .875rem;
  font-weight: 600;
  color: var(--brass, #0369a1);
  border: none;
  field-sizing: content;
  max-width: 42%;
}
.search-box input {
  min-width: 0;
  flex: 1;
  font: inherit;
  color: inherit;
  padding: 0 .75rem;
  text-overflow: ellipsis;
  background: transparent;
  border: 0;
  border-left: 1px solid var(--panel-border, #d1d5db);
  outline: none;
}
.search-box input::-webkit-search-cancel-button { display: none; }
.page__header .filter-toggle {
  width: auto;
  height: auto;
  gap: .5rem;
  padding: 0 1rem;
}
.filter-panel {
  flex-basis: 100%;
  display: flex;
  align-items: end;
  gap: .75rem;
  flex-wrap: wrap;
}
.filter-panel label {
  display: grid;
  flex: 1 1 12rem;
  min-width: 0;
  gap: .25rem;
  font-size: .9rem;
}
.filter-panel select { width: 100%; min-width: 0; }
.catalog-tools {
  flex-wrap: wrap;
  font-size: .9rem;
}
.result-count {
  font-weight: 600;
  margin-right: auto;
}
.view-switch { padding: 2px; }
.page-nav { font-variant-numeric: tabular-nums; }
.page-nav span { white-space: nowrap; }
@media (max-width: 560px) {
  .page { padding-inline: 1rem; }
  .header__intro h1 { font-size: clamp(1.25rem, 6vw, 1.6rem); }
  .page__header .filter-toggle { padding: 0 .7rem; }
  .filter-toggle span { display: none; }
  .catalog-tools { gap: .4rem; }
  .page-nav { margin-left: auto; }
  .search-box input { padding-inline: .4rem; }
  .search-box input::placeholder { text-overflow: ellipsis; }
  .search-box select { padding-inline: .2rem; }
  .search-box .tool { width: 34px; }
}
.results {
  display: grid;
  gap: 1rem;
}
.card {
  background: var(--panel-bg, #ffffff);
  border: 1px solid var(--panel-border, #e5e7eb);
  border-radius: 16px;
  padding: 1.25rem;
  box-shadow: 0 14px 35px rgba(15, 23, 42, 0.06);
}
.gallery {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 0.75rem;
}
.gallery-card {
  background: var(--panel-bg, #fff);
  border: 1px solid var(--panel-border, #e5e7eb);
  border-radius: 12px;
  padding: 0.75rem;
  text-align: center;
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.06);
}
.gallery-thumb img {
  width: 100%;
  aspect-ratio: 1/1;
  height: auto;
  object-fit: cover;
  border-radius: 10px;
  border: 1px solid var(--panel-border, #e5e7eb);
}
.card__header {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--panel-border, #f1f5f9);
  padding-bottom: 0.5rem;
}
.disk-card {
  min-width: 0;
  overflow-wrap: anywhere;
}
.disk-card .card__header {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: .45rem 1rem;
  padding-bottom: .85rem;
}
.disk-card .eyebrow { margin: 0; }
.disk-title, .disk-tags { grid-column: 1 / -1; }
.disk-title h2 { margin: 0; line-height: 1.25; }
.disk-title .muted { margin-top: .2rem; }
.disk-card .inline-actions { margin-block: -.4rem; }
@media (min-width: 561px) {
  .disk-card .inline-actions {
    grid-area: 1 / 2 / 3 / 3;
    align-self: start;
  }
  .disk-title { grid-column: 1; }
}
.compact-list {
  gap: 0;
  border: 1px solid var(--panel-border, #dfe6ef);
  border-radius: 14px;
  background: var(--panel-bg, white);
}
.compact-list .disk-card {
  padding: .5rem .9rem;
  border: none;
  background: transparent;
  border-radius: 0;
  box-shadow: none;
}
.compact-list .disk-card + .disk-card {
  border-top: 1px solid var(--panel-border, #e5e7eb);
}
.compact-list .card__header {
  position: relative;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: .5rem 1rem;
  padding: 0;
  border: 0;
}
.compact-list .inline-actions {
  grid-area: auto;
  align-self: center;
  margin: 0;
}
.compact-list .disk-body {
  padding-bottom: .5rem;
}
.row-toggle {
  display: flex;
  align-items: center;
  gap: .8rem;
  text-align: left;
  padding: 0;
  font: inherit;
  color: inherit;
  border: none;
  background: transparent;
  min-width: 0;
}
.row-toggle:hover {
  transform: none;
  box-shadow: none;
}
.row-toggle:is(:hover, :focus-visible) strong {
  color: var(--brass, #0369a1);
}
.row-toggle::before {
  content: '';
  width: .5rem;
  height: .5rem;
  flex: none;
  border: solid var(--brass, #0369a1);
  border-width: 0 2px 2px 0;
  transform: rotate(-45deg);
}
.row-toggle[aria-expanded="true"]::before { transform: rotate(45deg); }
.row-cover {
  flex: none;
  width: 54px;
  height: 54px;
  border-radius: 6px;
  object-fit: cover;
  background: var(--subtle-bg, #f1f5f9);
}
.no-cover {
  display: grid;
  place-items: center;
}
.no-cover::before {
  content: '';
  width: 68%;
  height: 68%;
  background: var(--muted, #64748b);
  -webkit-mask: var(--icon) center / contain no-repeat;
  mask: var(--icon) center / contain no-repeat;
}
.row-title { min-width: 0; }
.row-title > * {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.row-toggle[aria-expanded="true"] .row-title > * { white-space: normal; }
.row-title .muted, .row-info { font-size: .9rem; }
.row-info {
  display: grid;
  grid-template-columns: 4ch 7rem;
  align-items: center;
  justify-items: center;
  gap: 1rem;
  font-variant-numeric: tabular-nums;
}
.row-info .tag { max-width: 100%; text-align: center; }
.compact-list .disk-title {
  grid-column: 1 / -1;
  border-top: 1px solid var(--panel-border, #e5e7eb);
  padding-top: .75rem;
}
@media (max-width: 700px) {
  .compact-list .disk-card { padding: .55rem .7rem; }
  .compact-list .card__header {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: .25rem .4rem;
  }
  .compact-list .row-toggle { grid-column: 1 / -1; gap: .6rem; }
  .compact-list .inline-actions { gap: 0; margin-right: -.45rem; }
  .row-info { display: flex; gap: .5rem; }
  .row-info .tag { font-size: .8rem; padding: .2rem .45rem; }
  .row-info .muted:empty { display: none; }
  .row-cover { width: 46px; height: 46px; }
}
.disk-tags:empty {
  display: none;
}
.tags {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  align-items: center;
}
.tag {
  background: var(--tag-bg, #eef2ff);
  color: var(--tag-text, #4338ca);
  border-radius: 999px;
  padding: 0.35rem 0.7rem;
  font-size: 0.9rem;
  border: 1px solid var(--tag-border, #e0e7ff);
}
.tag--location {
  background: var(--success-bg, #ecfdf3);
  color: var(--success, #166534);
  border-color: var(--success-border, #bbf7d0);
}
.thumbs {
  display: flex;
  gap: .75rem;
  align-items: flex-start;
}
.thumbs--primary { flex: none; }
.thumbs--extra { flex-wrap: wrap; }
.thumbs .thumb {
  min-width: 0;
  max-width: calc(50% - .375rem);
}
.thumbs .thumb:only-child { max-width: 100%; }
.inline-actions {
  display: flex;
  align-self: center;
  margin-left: auto;
  gap: 0.5rem;
}
.inline-actions button {
  position: relative;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--brass, #0ea5e9);
  transform: none;
  box-shadow: none;
}
.inline-actions button::before {
  content: '';
  width: 22px;
  height: 22px;
  background: currentColor;
  -webkit-mask: var(--icon) center / contain no-repeat;
  mask: var(--icon) center / contain no-repeat;
}
.inline-actions button:is(:hover, :focus-visible, [aria-expanded="true"]) {
  background: var(--tint, #f0f9ff);
}
.inline-actions button:focus-visible {
  outline: 2px solid var(--brass, #0369a1);
  outline-offset: 2px;
}
.inline-actions button:is(:hover, :focus-visible)::after {
  content: attr(aria-label);
  position: absolute;
  z-index: 2;
  top: calc(100% + 8px);
  left: 50%;
  transform: translateX(-50%);
  pointer-events: none;
  white-space: nowrap;
  background: var(--paper, #0f172a);
  color: var(--page-bg, white);
  padding: .4rem .7rem;
  border-radius: 7px;
  font-size: .875rem;
  box-shadow: 0 4px 12px #0f172a26;
}
.inline-actions button:last-child::after {
  left: auto;
  right: 0;
  transform: none;
}
.error-inline {
  color: var(--danger, #b91c1c);
}
.thumb {
  width: 148px;
  border: 1px solid var(--panel-border, #e5e7eb);
  border-radius: 12px;
  overflow: hidden;
  background: var(--panel-bg, #fff);
  box-shadow: 0 6px 16px rgba(15, 23, 42, 0.06);
  padding: 0;
}
.thumb img {
  width: 100%;
  aspect-ratio: 1/1;
  height: auto;
  object-fit: cover;
  display: block;
}
.thumb .eyebrow {
  padding: 0.35rem;
  margin: 0;
  font-size: 0.8rem;
  text-align: center;
  color: var(--muted, #475569);
}
.disk-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: .85rem;
  margin-top: 1rem;
}
.disk-summary {
  display: flex;
  align-items: center;
  gap: 1.5rem;
}
.meta, .technical-fields {
  display: grid;
  flex: 1;
  min-width: 0;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: .85rem 1rem;
  font-size: .925rem;
}
.meta p, .disk-panel p { margin: 0; }
.meta :deep(strong), .technical-fields strong {
  display: block;
  color: var(--muted, #526479);
  font-size: .85rem;
}
.meta :deep(strong) { font-weight: 600; }
.notes p { margin: .25rem 0; }
@media (max-width: 880px) {
  .disk-summary { flex-direction: column; align-items: stretch; gap: 1rem; }
  .thumbs--primary { justify-content: center; }
}
@media (max-width: 560px) {
  .disk-card { padding: .85rem; }
  .disk-card .card__header { gap: .5rem; }
  .disk-card .inline-actions { gap: 0; margin-right: -.5rem; }
  .disk-tags { gap: .35rem; }
  .disk-tags .tag { font-size: .8rem; padding: .25rem .55rem; }
  .meta { gap: .5rem; }
  .technical-fields { grid-template-columns: 1fr; gap: .5rem; }
}
.notes {
  background: var(--subtle-bg, #f8fafc);
  border: 1px dashed var(--input-border, #d8dee9);
  border-radius: 12px;
  padding: 0.75rem 0.9rem;
}
.section-toggles {
  display: flex;
  flex-wrap: wrap;
  gap: .45rem;
}
.section-toggles button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: .6rem;
  flex: 1 0 auto;
  padding: .6rem .8rem;
  min-height: 44px;
  color: var(--brass, #0369a1);
  background: var(--subtle-bg, #f8fafc);
  border-color: var(--panel-border, #dbe4ef);
  font-size: .9rem;
}
.section-toggles button::before {
  content: '';
  width: .4rem;
  height: .4rem;
  border: solid currentColor;
  border-width: 0 2px 2px 0;
  transform: rotate(-45deg);
}
.section-toggles button:is(:hover, [aria-expanded="true"]) {
  border-color: var(--blue-border, #bae6fd);
  background: var(--tint, #eaf6ff);
  transform: none;
  box-shadow: none;
}
.section-toggles button[aria-expanded="true"]::before { transform: rotate(45deg); }
.disk-panel {
  border-top: 1px solid var(--panel-border, #e5e7eb);
  padding-top: .7rem;
  font-size: .925rem;
}
.disk-panel h3 { font-size: 1rem; margin: 0 0 .5rem; }
.disk-notes, .track-notes { white-space: pre-wrap; }
.tracks ol { margin: 0; padding: 0; list-style: none; }
.tracks li {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: .75rem;
  padding: .4rem 0;
}
.tracks li + li { border-top: 1px solid var(--panel-border, #e5e7eb); }
.track-meta { color: var(--brass, #0369a1); font-weight: 600; }
@media (max-width: 480px) {
  .section-toggles button { padding-inline: .4rem; font-size: .82rem; }
  .section-toggles button:first-child { flex-basis: 100%; }
}
.collection-lps ol {
  padding-left: 1.1rem;
  margin: 0.5rem 0 0;
  display: grid;
  gap: 0.35rem;
}
.collection-lps li {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
  align-items: center;
}
.track-notes {
  margin: 0.15rem 0 0;
  color: var(--muted, #6b7280);
  font-size: 0.95rem;
}
.empty {
  text-align: center;
  color: var(--muted, #6b7280);
  padding: 2rem 0;
}

@media (max-width: 640px) {
  .card__header {
    flex-direction: column;
  }
  .tags {
    justify-content: flex-start;
  }
}
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.35);
  display: grid;
  place-items: center;
  z-index: 50;
  padding: 1rem;
}
.modal.modal--image {
  max-width: 960px;
  width: 100%;
}
.modal {
  background: var(--panel-bg, #fff);
  border: 1px solid var(--panel-border, #e5e7eb);
  border-radius: 14px;
  padding: 1rem;
  box-shadow: 0 20px 60px rgba(15, 23, 42, 0.25);
  max-height: 90vh;
  display: flex;
  flex-direction: column;
}
.modal__body {
  display: grid;
  justify-items: center;
  gap: 0.5rem;
  overflow: auto;
}
.modal.modal--lp {
  max-width: 1000px;
}
.modal.modal--lp .modal__body {
  justify-items: stretch;
  gap: 0.75rem;
}
.modal-meta {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 0.25rem;
}
.modal-images {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 0.5rem;
}
.modal-img img {
  width: 100%;
  aspect-ratio: auto 1;
  border-radius: 10px;
  border: 1px solid var(--panel-border, #e5e7eb);
  object-fit: cover;
}
.modal-tracks ol {
  padding-left: 1.1rem;
  margin: 0.25rem 0 0;
  display: grid;
  gap: 0.2rem;
}
.modal-image {
  max-width: 100%;
  max-height: 80vh;
  border-radius: 12px;
  border: 1px solid var(--panel-border, #e5e7eb);
  box-shadow: 0 20px 60px rgba(15, 23, 42, 0.3);
}
</style>
