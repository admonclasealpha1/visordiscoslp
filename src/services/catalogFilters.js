import { rankedTerms, suggestionKey } from './catalogSuggestions.js'

export const filterFields = {
  genre: 'Género',
  subgenre: 'Subgénero',
  artist: 'Artista',
  format: 'Formato',
  country: 'País',
  label: 'Sello discográfico',
}

export function catalogFilters(saved = {}) {
  const filters = {}
  for (const key of Object.keys(filterFields)) {
    filters[key] = typeof saved[key] === 'string' ? saved[key] : ''
  }
  filters.ownership = ['owned', 'shared'].includes(saved.ownership) ? saved.ownership : ''
  filters.locationColor = /^#[0-9a-f]{6}$/i.test(saved.locationColor) ? saved.locationColor.toUpperCase() : ''
  filters.from = /^\d{4}$/.test(saved.from) ? String(saved.from) : ''
  filters.to = /^\d{4}$/.test(saved.to) ? String(saved.to) : ''
  return filters
}

export function filterOptions(records, field) {
  return rankedTerms(records, field).map(item => item.value)
    .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }))
}

export function catalogFilterPredicate(filters) {
  const fields = Object.keys(filterFields).filter(key => filters[key])
    .map(key => [key, suggestionKey(filters[key])])
  return lp => {
    if (filters.ownership && Boolean(lp.isShared) !== (filters.ownership === 'shared')) return false
    if (filters.locationColor && String(lp.locationColor ?? '').trim().toUpperCase() !== filters.locationColor) return false
    if (filters.from || filters.to) {
      const year = String(lp.year ?? '').trim()
      if (!/^\d{4}$/.test(year) || (filters.from && year < filters.from) || (filters.to && year > filters.to)) return false
    }
    return fields.every(([key, value]) => suggestionKey(lp[key]) === value)
  }
}
