<script setup>
import { onMounted, ref, computed, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useLpStore } from '@/stores/lp'
import { useCollectionStore } from '@/stores/collections'
import { useRouter } from 'vue-router'
import PlayCount from '@/components/PlayCount.vue'

const lpStore = useLpStore()
const { items, loading } = storeToRefs(lpStore)
const collectionStore = useCollectionStore()
const { items: collectionItems, loading: collectionsLoading } = storeToRefs(collectionStore)

const term = ref('')
const searchMode = ref('lps')
const router = useRouter()
const showImageModal = ref(false)
const modalImageSrc = ref('')
const modalLabel = ref('')
const pageSize = ref(10)
const currentPage = ref(1)
const viewMode = ref('list')
const showLpModal = ref(false)
const selectedLp = ref(null)
const selectedGenre = ref('Todos')
const selectedSubgenre = ref('Todos')
const expandedMoreImages = ref({})
const extraImagesByLp = ref({})
const loadingMoreImages = ref({})
const moreImagesError = ref({})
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

const saveSearchState = () => {
  if (typeof window === 'undefined') return
  const hasSearch =
    term.value.trim().length > 0 ||
    selectedGenre.value !== 'Todos' ||
    selectedSubgenre.value !== 'Todos' ||
    viewMode.value !== 'list' ||
    searchMode.value !== 'lps'
  if (!hasSearch) {
    sessionStorage.removeItem(STORAGE_KEY)
    return
  }
  const payload = {
    ts: Date.now(),
    term: term.value,
    selectedGenre: selectedGenre.value,
    selectedSubgenre: selectedSubgenre.value,
    pageSize: pageSize.value,
    currentPage: currentPage.value,
    viewMode: viewMode.value,
    searchMode: searchMode.value,
  }
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
}

const restoreSearchState = () => {
  if (typeof window === 'undefined') return null
  const raw = sessionStorage.getItem(STORAGE_KEY)
  if (!raw) return null
  try {
    const data = JSON.parse(raw)
    if (!data?.ts || Date.now() - data.ts > STORAGE_TTL_MS) {
      sessionStorage.removeItem(STORAGE_KEY)
      return null
    }
    return data
  } catch (err) {
    sessionStorage.removeItem(STORAGE_KEY)
    return null
  }
}

onMounted(async () => {
  const saved = restoreSearchState()
  if (saved) {
    term.value = saved.term || ''
    selectedGenre.value = saved.selectedGenre || 'Todos'
    selectedSubgenre.value = saved.selectedSubgenre || 'Todos'
    pageSize.value = saved.pageSize || 10
    currentPage.value = saved.currentPage || 1
    viewMode.value = saved.viewMode || 'list'
    searchMode.value = saved.searchMode || 'lps'
  }
  if (!collectionItems.value.length) {
    await collectionStore.fetchAll()
  }
  if (term.value.trim()) {
    if (searchMode.value === 'lps') {
      await lpStore.search(term.value)
    } else {
      await lpStore.fetchAll()
    }
  } else {
    await lpStore.fetchAll()
  }
  setPage(currentPage.value)
})

const handleSearch = async () => {
  currentPage.value = 1
  if (searchMode.value === 'collections') {
    if (!lpStore.items.length) {
      await lpStore.fetchAll()
    }
    saveSearchState()
    return
  }
  await lpStore.search(term.value)
  saveSearchState()
}

const clearSearch = () => {
  term.value = ''
  lpStore.fetchAll()
  saveSearchState()
}

const formatDate = (value) => {
  if (!value) return '—'
  if (typeof value.toDate === 'function') return value.toDate().toLocaleDateString('es-CO')
  return typeof value === 'string' ? value : '—'
}

const goToEdit = (id) => {
  router.push({ name: 'lp-edit', params: { id } })
}

const goToNew = () => {
  router.push({ name: 'lp-new' })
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
    await lpStore.fetchAll()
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
    const rows = lpStore.items.map((lp) =>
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

const totalPages = computed(() => Math.max(1, Math.ceil(items.value.length / pageSize.value)))
const filteredItems = computed(() =>
  items.value.filter((lp) => {
    const g = lp.genre || 'Sin género'
    const sg = lp.subgenre || 'Sin subgénero'
    const genreOk = selectedGenre.value === 'Todos' || g === selectedGenre.value
    const subOk = selectedSubgenre.value === 'Todos' || sg === selectedSubgenre.value
    return genreOk && subOk
  })
)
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
  saveSearchState()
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
  saveSearchState()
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

const toggleMoreImages = async (id) => {
  if (!id) return
  const expanded = Boolean(expandedMoreImages.value[id])
  if (expanded) {
    expandedMoreImages.value = { ...expandedMoreImages.value, [id]: false }
    return
  }
  if (!extraImagesByLp.value[id]) {
    loadingMoreImages.value = { ...loadingMoreImages.value, [id]: true }
    moreImagesError.value = { ...moreImagesError.value, [id]: '' }
    try {
      const fullLp = await lpStore.fetchById(id)
      extraImagesByLp.value = { ...extraImagesByLp.value, [id]: buildAdditionalImages(fullLp) }
    } catch (err) {
      moreImagesError.value = {
        ...moreImagesError.value,
        [id]: err.message || 'No se pudieron cargar las imágenes adicionales.',
      }
    } finally {
      loadingMoreImages.value = { ...loadingMoreImages.value, [id]: false }
    }
  }
  expandedMoreImages.value = { ...expandedMoreImages.value, [id]: true }
}

watch([selectedGenre, selectedSubgenre], () => {
  currentPage.value = 1
  saveSearchState()
})

watch(currentPage, () => {
  saveSearchState()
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

const collectionMap = computed(
  () => new Map(collectionItems.value.map((collection) => [collection.id, collection]))
)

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
  const q = term.value.trim().toLowerCase()
  const list = collectionItems.value
  if (!q) return list
  return list.filter((c) => (c.name || '').toLowerCase().includes(q))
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

watch(searchMode, async (mode) => {
  currentPage.value = 1
  if (mode === 'collections') {
    await lpStore.fetchAll()
    if (!collectionItems.value.length) {
      await collectionStore.fetchAll()
    }
  } else {
    await lpStore.search(term.value)
  }
  saveSearchState()
})
</script>

<template>
  <main class="page">
    <header class="page__header">
      <div class="header__intro">
        <p class="eyebrow">Colección en Firestore / colección lps</p>
        <h1>LPs disponibles</h1>
        <p class="muted">Consulta tu catálogo y revisa los tracks guardados en Firebase.</p>
        <div class="header__actions">
          <button type="button" @click="goToNew">Agregar LP</button>
          <button type="button" class="ghost" :disabled="exportingCsv || loading" @click="downloadCatalogCsv">
            {{ exportingCsv ? 'Descargando CSV...' : 'Descargar CSV' }}
          </button>
          <button v-if="searchMode === 'collections'" type="button" class="ghost" @click="openCollectionModal()">
            Nueva colección
          </button>
        </div>
      </div>
      <form class="filters" @submit.prevent="handleSearch">
        <label for="artist">
          {{ searchMode === 'collections' ? 'Buscar colección' : 'Buscar por artista, álbum, track o compositor' }}
        </label>
        <div class="filter-row">
          <input
            id="artist"
            v-model="term"
            type="search"
            :placeholder="
              searchMode === 'collections'
                ? 'Ej: Grandes compositores, Colección Queen...'
                : 'Ej: artista, álbum, título de track, compositor, UPC, matriz, notas...'
            "
            autocomplete="off"
          />
          <button type="submit">Buscar</button>
          <button type="button" class="ghost" @click="clearSearch">Limpiar</button>
        </div>
        <div class="filter-row">
          <label class="inline">
            <span>Buscar en</span>
            <select v-model="searchMode">
              <option value="lps">LPs</option>
              <option value="collections">Colecciones</option>
            </select>
          </label>
          <label class="inline">
            <span>Género</span>
            <select v-model="selectedGenre" :disabled="searchMode !== 'lps'">
              <option>Todos</option>
              <option v-for="g in genreOptions" :key="g">{{ g }}</option>
            </select>
          </label>
          <label class="inline">
            <span>Subgénero</span>
            <select v-model="selectedSubgenre" :disabled="searchMode !== 'lps'">
              <option>Todos</option>
              <option v-for="sg in subgenreOptions" :key="sg">{{ sg }}</option>
            </select>
          </label>
        </div>
      </form>
      <div class="view-switch" v-if="searchMode === 'lps'">
        <span>Vista:</span>
        <button type="button" :class="{ active: viewMode === 'list' }" @click="setViewMode('list')">
          Lista detallada
        </button>
        <button type="button" :class="{ active: viewMode === 'cover' }" @click="setViewMode('cover')">
          Portadas
        </button>
        <button type="button" :class="{ active: viewMode === 'sideA' }" @click="setViewMode('sideA')">
          Lado A
        </button>
      </div>
    </header>

    <section v-if="searchMode === 'collections'" class="results">
      <div v-if="collectionsLoading" class="empty">
        <p>Cargando colecciones...</p>
      </div>
      <div v-else-if="!collectionStats.length" class="empty">
        <p>No hay colecciones para mostrar todavía.</p>
      </div>
      <article v-else v-for="collection in collectionStats" :key="collection.id" class="card">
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

    <section v-else-if="viewMode === 'list' && paginatedItems.length" class="results">
      <div class="pager">
        <div class="page-size">
          <span>Mostrar</span>
          <button type="button" :class="{ active: pageSize === 10 }" @click="changePageSize(10)">10</button>
          <button type="button" :class="{ active: pageSize === 20 }" @click="changePageSize(20)">20</button>
          <button type="button" :class="{ active: pageSize === 50 }" @click="changePageSize(50)">50</button>
          <button type="button" :class="{ active: pageSize === 100 }" @click="changePageSize(100)">100</button>
          <span>por página</span>
        </div>
        <div class="page-nav">
          <button type="button" class="ghost" :disabled="currentPage === 1" @click="setPage(currentPage - 1)">
            Anterior
          </button>
          <span>Página {{ currentPage }} / {{ totalPages }}</span>
          <button
            type="button"
            class="ghost"
            :disabled="currentPage === totalPages"
            @click="setPage(currentPage + 1)"
          >
            Siguiente
          </button>
        </div>
      </div>

      <article v-for="lp in paginatedItems" :key="lp.id" class="card">
        <header class="card__header">
          <div>
            <p class="eyebrow">{{ lp.label || '—' }} · {{ lp.catalogNumber || 'Sin catálogo' }}</p>
            <h2>{{ lp.album || 'Álbum sin título' }}</h2>
            <p class="muted">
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
          <div class="tags">
            <span class="tag">{{ lp.format || 'Sin formato' }}</span>
            <span class="tag">{{ lp.vinylColor || 'Color estándar' }}</span>
            <span class="tag">{{ lp.weight || 'Peso estándar' }}</span>
            <span v-if="lp.isShared" class="tag">Compartido</span>
            <span v-if="lp.locationCode" class="tag tag--location">Ubicación: {{ lp.locationCode }}</span>
          </div>
          <router-link :to="{ name: 'listen', params: { id: lp.id } }">Escuchar y grabar</router-link>
          <button class="ghost" type="button" @click="goToEdit(lp.id)">Editar</button>
        </header>

        <div class="grid">
          <div class="meta">
            <p><strong>Edición:</strong> {{ lp.edition || '—' }}</p>
            <p><strong>Fuente:</strong> {{ lp.informationSource || '—' }}</p>
            <p><strong>Estado tapa:</strong> {{ lp.coverState || '—' }}</p>
            <p><strong>Estado disco:</strong> {{ lp.recordState || '—' }}</p>
            <p><strong>Creado:</strong> {{ formatDate(lp.createdAt) }}</p>
            <p><strong>Ubicación física:</strong> {{ lp.locationCode || '—' }}</p>
            <p v-if="lp.locationColor"><strong>Color de ubicación:</strong> <span class="swatch" :style="{ backgroundColor: lp.locationColor }"></span> {{ lp.locationColor }}</p>
            <p><PlayCount :lp-id="lp.id" /></p>
            <p><strong>Código de barras / UPC:</strong> {{ lp.barcode || '—' }}</p>
            <p><strong>Matrix / Runout:</strong> {{ lp.matrixRunout || '—' }}</p>
          </div>
          <div class="thumbs" v-if="lp.coverFrontUrl || lp.sideAUrl">
            <button v-if="lp.coverFrontUrl" type="button" class="thumb" @click="openImageModal(lp.coverFrontUrl, 'Portada')">
              <img :src="lp.coverFrontUrl" alt="Portada" />
              <p class="eyebrow">Portada</p>
            </button>
            <button v-if="lp.sideAUrl" type="button" class="thumb" @click="openImageModal(lp.sideAUrl, 'Lado A')">
              <img :src="lp.sideAUrl" alt="Lado A" />
              <p class="eyebrow">Lado A</p>
            </button>
          </div>
          <div class="inline-actions">
            <button type="button" class="ghost" @click="toggleMoreImages(lp.id)">
              {{ expandedMoreImages[lp.id] ? 'Ocultar más imágenes' : 'Ver más imágenes' }}
            </button>
            <span v-if="loadingMoreImages[lp.id]" class="muted">Cargando imágenes...</span>
          </div>
          <p v-if="moreImagesError[lp.id]" class="muted error-inline">{{ moreImagesError[lp.id] }}</p>
          <div v-if="expandedMoreImages[lp.id]" class="thumbs thumbs--extra">
            <button
              v-for="img in extraImagesByLp[lp.id] || []"
              :key="`${lp.id}-${img.label}-${img.url}`"
              type="button"
              class="thumb"
              @click="openImageModal(img.url, img.label)"
            >
              <img :src="img.url" :alt="img.label" />
              <p class="eyebrow">{{ img.label }}</p>
            </button>
            <p v-if="!loadingMoreImages[lp.id] && !(extraImagesByLp[lp.id] || []).length" class="muted">
              No hay más imágenes en este LP.
            </p>
          </div>
          <div class="notes" v-if="lp.notes">
            <p class="eyebrow">Notas</p>
            <p>{{ lp.notes }}</p>
          </div>
          <div class="tracks" v-if="Array.isArray(lp.tracks) && lp.tracks.length">
            <details>
              <summary>Ver {{ lp.tracks.length }} tracks</summary>
              <ol>
                <li v-for="track in lp.tracks" :key="track.number">
                  <div class="track-line">
                    <span class="track-meta">
                      <strong>{{ track.side || '—' }}</strong>
                      <span class="dot" />
                      <span>#{{ track.number }}</span>
                    </span>
                    <div class="track-title">
                      <span>{{ track.title || 'Título desconocido' }}</span>
                      <span class="composer">{{ track.duration || '' }}</span>
                    </div>
                    <span class="composer">
                      {{ track.composer ? `Comp: ${track.composer}` : '' }}
                    </span>
                  </div>
                  <p v-if="track.trackNotes" class="track-notes">{{ track.trackNotes }}</p>
                </li>
              </ol>
            </details>
          </div>
        </div>
      </article>
    </section>

    <section v-else-if="(viewMode === 'cover' || viewMode === 'sideA') && displayItems.length">
      <div class="pager">
        <div class="page-size">
          <span>Mostrar</span>
          <button type="button" :class="{ active: pageSize === 10 }" @click="changePageSize(10)">10</button>
          <button type="button" :class="{ active: pageSize === 20 }" @click="changePageSize(20)">20</button>
          <button type="button" :class="{ active: pageSize === 50 }" @click="changePageSize(50)">50</button>
          <button type="button" :class="{ active: pageSize === 100 }" @click="changePageSize(100)">100</button>
          <span>por página</span>
        </div>
        <div class="page-nav">
          <button type="button" class="ghost" :disabled="currentPage === 1" @click="setPage(currentPage - 1)">
            Anterior
          </button>
          <span>Página {{ currentPage }} / {{ totalPages }}</span>
          <button
            type="button"
            class="ghost"
            :disabled="currentPage === totalPages"
            @click="setPage(currentPage + 1)"
          >
            Siguiente
          </button>
        </div>
      </div>
      <div class="gallery">
        <article v-for="lp in displayItems" :key="lp.id" class="gallery-card" @click="openLpModal(lp)">
          <div class="gallery-thumb">
            <img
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
            <p><PlayCount :lp-id="selectedLp.id" /></p>
          </div>
          <div class="modal-images" v-if="lpImages.length">
            <article v-for="img in lpImages" :key="img.label" class="modal-img">
              <img :src="img.url" :alt="img.label" />
              <p class="eyebrow">{{ img.label }}</p>
            </article>
          </div>
          <div v-if="Array.isArray(selectedLp.tracks) && selectedLp.tracks.length" class="modal-tracks">
            <p class="eyebrow">Tracks ({{ selectedLp.tracks.length }})</p>
            <ol>
              <li v-for="track in selectedLp.tracks" :key="`${track.side}-${track.number}-${track.title}`">
                <strong>{{ track.side || '—' }}</strong> #{{ track.number }} — {{ track.title }}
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
  padding: 3rem 1.5rem 4rem;
}
.page__header {
  display: grid;
  gap: 1rem;
  align-items: end;
  margin-bottom: 1.5rem;
}
.header__intro {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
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
.filters {
  background: var(--panel-bg, rgba(255, 255, 255, 0.7));
  border: 1px solid var(--panel-border, #e5e7eb);
  border-radius: 14px;
  padding: 1rem;
  box-shadow: 0 8px 30px rgba(15, 23, 42, 0.05);
}
.filters label {
  display: block;
  font-weight: 600;
  margin-bottom: 0.35rem;
}
.filters .inline {
  display: grid;
  gap: 0.35rem;
  font-weight: 600;
}
.filters select {
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--input-border, #d1d5db);
  border-radius: 10px;
}
.filter-row {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}
input[type='search'] {
  flex: 1;
  min-width: 220px;
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--input-border, #d1d5db);
  border-radius: 10px;
  font-size: 1rem;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}
input[type='search']:focus {
  outline: none;
  border-color: #0ea5e9;
  box-shadow: 0 0 0 4px rgba(14, 165, 233, 0.15);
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
.view-switch {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  align-items: center;
}
.view-switch button {
  padding: 0.35rem 0.65rem;
}
.view-switch .active {
  background: var(--action-bg, #0ea5e9);
  color: #fff;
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
.pager {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}
.page-size {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  flex-wrap: wrap;
}
.page-size button {
  padding: 0.3rem 0.6rem;
}
.page-size .active {
  background: var(--action-bg, #0ea5e9);
  color: #fff;
}
.page-nav {
  display: flex;
  gap: 0.5rem;
  align-items: center;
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
button.thumb {
  border: none;
  padding: 0;
  background: transparent;
  cursor: pointer;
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
  gap: 0.5rem;
  flex-wrap: wrap;
}
.thumbs--extra {
  align-items: flex-start;
}
.inline-actions {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  flex-wrap: wrap;
}
.error-inline {
  color: var(--danger, #b91c1c);
}
.thumb {
  width: 140px;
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
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 1rem;
  margin-top: 0.75rem;
}
.meta p,
.notes p {
  margin: 0.25rem 0;
}
.notes {
  background: var(--subtle-bg, #f8fafc);
  border: 1px dashed var(--input-border, #d8dee9);
  border-radius: 12px;
  padding: 0.75rem 0.9rem;
}
.tracks details {
  border: 1px solid var(--panel-border, #e5e7eb);
  border-radius: 12px;
  padding: 0.85rem 1rem;
  background: var(--subtle-bg, #fdfdfd);
}
.tracks {
  grid-column: 1 / -1;
}
.tracks summary {
  cursor: pointer;
  font-weight: 600;
  color: var(--brass, #0ea5e9);
}
.tracks ol {
  padding-left: 1.15rem;
  margin: 0.5rem 0 0;
  display: grid;
  gap: 0.4rem;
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
.track-line {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.track-meta {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--paper, #111827);
}
.dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: #9ca3af;
  display: inline-block;
}
.track-title {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  color: var(--paper, #111827);
}
.composer {
  color: var(--muted, #6b7280);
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
