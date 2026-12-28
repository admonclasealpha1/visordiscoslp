import { computed, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { listSortFields, sortResults } from '@/services/preferences'
import { normalizeSearch, searchFields, searchFieldText, searchPredicate } from '@/services/catalogSearch'
import { catalogFilters, filterFields, filterOptions, catalogFilterPredicate } from '@/services/catalogFilters'
import { rankedTerms, suggestionKey } from '@/services/catalogSuggestions'

// Cada vista conserva sus propios criterios sobre las fichas originales del usuario.
export function useCatalogQuery(items, { collectionMap, shelf = false, semantic = false } = {}) {
  const session = useAuthStore()
  const preferences = computed(() => session.preferences)
  const defaultSort = computed(() => semantic && preferences.value.semanticOrder === 'relevance'
    ? 'relevance' : preferences.value.sortBy)
  const defaultDescending = computed(() => defaultSort.value !== 'relevance' && preferences.value.descending)
  const defaults = computed(() => JSON.stringify([defaultSort.value, defaultDescending.value,
    preferences.value.searchField, preferences.value.showShared]))
  const sortField = ref(defaultSort.value)
  const descending = ref(defaultDescending.value)
  const term = ref('')
  const searchField = ref(preferences.value.searchField)
  const searchMode = computed(() => !shelf && !semantic && searchField.value === 'collections' ? 'collections' : 'lps')
  const searchLabel = computed(() => {
    if (searchField.value === 'collections') return 'Buscar colección'
    if (searchField.value === 'lps') return 'Buscar en mi colección'
    return 'Buscar por ' + searchFields[searchField.value].toLowerCase()
  })

  const filters = ref(catalogFilters())
  const filtersOpen = ref(false)
  const activeFilters = computed(() => {
    const { from, to, ...rest } = filters.value
    return Object.values(rest).filter(Boolean).length + Number(Boolean(from || to))
  })
  const resetFilters = () => { filters.value = catalogFilters() }
  const options = computed(() => {
    const records = items.value
    return Object.fromEntries(Object.keys(filterFields).map(field => [field, filterOptions(records, field)]))
  })
  const subgenres = computed(() => {
    const genre = suggestionKey(filters.value.genre)
    return genre
      ? filterOptions(items.value.filter(lp => suggestionKey(lp.genre) === genre), 'subgenre')
      : options.value.subgenre
  })
  const years = computed(() => filterOptions(items.value, 'year').filter(year => /^\d{4}$/.test(year)))
  const colors = computed(() => rankedTerms(items.value, 'locationColor'))
  const changeFilter = (key, value) => {
    const next = { ...filters.value, [key]: value }
    if (key === 'genre' && value && next.subgenre) {
      const compatible = items.value.some(lp => suggestionKey(lp.genre) === suggestionKey(value)
        && suggestionKey(lp.subgenre) === suggestionKey(next.subgenre))
      if (!compatible) next.subgenre = ''
    }
    if (next.from && next.to && next.from > next.to) {
      if (key === 'from') next.to = value
      else next.from = value
    }
    filters.value = next
  }
  watch(() => preferences.value.showShared, () => changeFilter('ownership', ''))

  const searchIndex = computed(() => {
    const field = searchField.value
    if (field === 'collections') return items.value.map(lp => normalizeSearch(lp.collectionName))
    const collections = field === 'lps' ? collectionMap?.value : null
    return items.value.map(lp => searchFieldText(lp, field, collections?.get(lp.collectionId)?.name))
  })
  const matchesSearch = computed(() => searchPredicate(term.value))
  const filterMask = computed(() => activeFilters.value
    ? items.value.map(catalogFilterPredicate(filters.value)) : null)
  const matchingItems = computed(() => {
    const indexText = searchMode.value === 'lps' && term.value.trim() ? searchIndex.value : null
    const matches = matchesSearch.value
    const mask = filterMask.value
    return items.value.filter((lp, index) =>
      (!mask || mask[index]) && (!indexText || matches(indexText[index])))
  })
  const filteredItems = computed(() => sortResults(matchingItems.value, sortField.value, descending.value))
  function resetOrder() {
    sortField.value = defaultSort.value
    descending.value = defaultDescending.value
  }
  function resetQuery() {
    resetOrder()
    term.value = ''
    searchField.value = preferences.value.searchField
    resetFilters()
    filtersOpen.value = false
  }
  watch([defaultSort, defaultDescending], resetOrder)
  watch(() => preferences.value.searchField, value => { searchField.value = value })
  watch(sortField, value => { if (value === 'relevance') descending.value = false })

  function snapshot() {
    return {
      term: term.value, searchField: searchField.value, filters: filters.value,
      filtersOpen: filtersOpen.value, sortField: sortField.value, descending: descending.value,
    }
  }

  function restore(data) {
    term.value = typeof data.term === 'string' ? data.term : ''
    filters.value = catalogFilters(data.filters ?? {
      genre: data.selectedGenre === 'Todos' ? '' : data.selectedGenre,
      subgenre: data.selectedSubgenre === 'Todos' ? '' : data.selectedSubgenre,
    })
    if (!preferences.value.showShared) filters.value.ownership = ''
    if (Object.hasOwn(listSortFields, data.sortField) || (semantic && data.sortField === 'relevance')) {
      sortField.value = data.sortField
      descending.value = data.descending === true
    }
    const field = data.searchField ?? data.searchMode
    if (field === 'collections' || Object.hasOwn(searchFields, field)) searchField.value = field
    filtersOpen.value = Boolean(data.filtersOpen)
  }

  return {
    preferences, defaults, semantic, resetQuery, sortField, descending, term, searchField, searchMode, searchLabel,
    filters, filtersOpen, activeFilters, options, subgenres, years, colors, changeFilter,
    resetFilters, matchesSearch, filteredItems, snapshot, restore,
  }
}
