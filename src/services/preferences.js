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
export const sortFields = {
  artist: 'Artista',
  album: 'Álbum',
  year: 'Año',
  number: 'Número',
  locationCode: 'Ubicación',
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
    sortBy: validOption(sortFields, data?.sortBy) ? data.sortBy : 'artist',
    showShared: typeof data?.showShared === 'boolean' ? data.showShared : true,
    theme: validOption(themes, data?.theme) ? data.theme : fallbackTheme,
  }
}

const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' })
function compare(a, b) {
  const left = String(a ?? '').trim()
  const right = String(b ?? '').trim()
  if (!left || !right) return Number(!left) - Number(!right)
  return collator.compare(left, right)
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
