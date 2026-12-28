import { searchFields } from './catalogSearch.js'

export const startPages = {
  shelf: 'Estantería 3D',
  'my-collection': 'Mi colección',
  lps: 'LPs disponibles',
}
export const catalogViews = {
  compact: 'Lista compacta',
  list: 'Lista detallada',
  cover: 'Portadas',
  sideA: 'Lado A',
}
export const listSortFields = {
  locationCode: 'Código físico',
  artist: 'Artista',
  album: 'Álbum',
  year: 'Año de publicación',
  number: 'Número',
  createdAt: 'Fecha de registro',
  catalogNumber: 'Número de catálogo',
}

export const pageSizes = [10, 20, 50, 100]
export const themes = { light: 'Claro', dark: 'Oscuro', system: 'Automático' }

const validOption = (choices, value) => typeof value === 'string' && Object.hasOwn(choices, value)

export function normalizePreferences(data, fallbackTheme = 'light') {
  const startPage = data?.startPage === 'dashboard' ? 'my-collection' : data?.startPage
  return {
    startPage: validOption(startPages, startPage) ? startPage : 'shelf',
    view: validOption(catalogViews, data?.view) ? data.view : 'compact',
    pageSize: pageSizes.includes(data?.pageSize) ? data.pageSize : 10,
    sortBy: validOption(listSortFields, data?.sortBy) ? data.sortBy : 'locationCode',
    descending: data?.descending === true,
    searchField: validOption(searchFields, data?.searchField) ? data.searchField : 'lps',
    rememberSearch: data?.rememberSearch !== false,
    semanticOrder: data?.semanticOrder === 'catalog' ? 'catalog' : 'relevance',
    semanticLimit: [3, 5, 10].includes(data?.semanticLimit) ? data.semanticLimit : 5,
    showShared: typeof data?.showShared === 'boolean' ? data.showShared : true,
    theme: validOption(themes, data?.theme) ? data.theme : fallbackTheme,
  }
}

const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' })
function compare(a, b, descending = false) {
  const left = String(a ?? '').trim()
  const right = String(b ?? '').trim()
  if (!left || !right) return Number(!left) - Number(!right)
  return descending ? collator.compare(right, left) : collator.compare(left, right)
}

function registrationDate(value) {
  const seconds = value?.seconds ?? value?._seconds
  if (Number.isFinite(seconds)) return seconds * 1000 + (value.nanoseconds ?? value._nanoseconds ?? 0) / 1e6
  const time = value?.toMillis?.() ?? (typeof value === 'number' ? value : Date.parse(value))
  return Number.isFinite(time) ? time : null
}

// Sólo cambia el criterio principal al invertir el orden. Los vacíos siempre van al final.
export function sortResults(records, field, descending = false) {
  if (field === 'relevance') return descending ? [...records].reverse() : records
  return [...records].sort((a, b) => {
    let result
    if (field === 'createdAt') {
      const left = registrationDate(a.createdAt)
      const right = registrationDate(b.createdAt)
      result = left == null || right == null
        ? Number(left == null) - Number(right == null)
        : descending ? right - left : left - right
    } else {
      result = compare(a[field], b[field], descending)
    }
    return result || compare(a.artist, b.artist)
      || (field === 'locationCode' && compare(a.year, b.year))
      || compare(a.album, b.album) || compare(a.id, b.id)
  })
}

// Sort a copy so the preference never changes the stored catalog or its export.
export function presentCatalog(records, { showShared, sortBy }) {
  const rows = records.filter(lp => showShared || !lp.isShared)
  return rows.sort((a, b) => {
    const left = a.raw ?? a
    const right = b.raw ?? b
    return compare(left[sortBy], right[sortBy])
      || compare(left.artist, right.artist)
      || compare(left.album, right.album)
  })
}
