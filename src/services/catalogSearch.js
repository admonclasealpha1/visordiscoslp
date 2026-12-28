export const normalizeSearch = value => String(value ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .trim()

// Build once per catalog change. A query can combine words from different fields.
export function catalogText(lp, collectionName = lp.collectionName) {
  const fields = [
    lp.artist, lp.album, lp.catalogNumber, lp.label, lp.country, lp.year,
    lp.edition, lp.informationSource, lp.barcode, lp.matrixRunout, lp.locationCode,
    lp.number, lp.notes, collectionName, lp.collectionDiscNumber, lp.collectionSideInfo,
    lp.genre, lp.subgenre, lp.format, lp.rpm, lp.vinylColor, lp.weight, lp.coverState, lp.recordState,
  ]
  if (Array.isArray(lp.extraImages)) {
    for (const image of lp.extraImages) fields.push(image?.name)
  }
  if (Array.isArray(lp.tracks)) {
    for (const track of lp.tracks) fields.push(track?.title, track?.composer, track?.trackNotes)
  }
  return normalizeSearch(fields.join(' '))
}

export const searchFields = {
  lps: 'Todos los campos',
  artist: 'Artista',
  album: 'Álbum',
  locationCode: 'Código físico',
  title: 'Canción',
  composer: 'Compositor',
  label: 'Sello discográfico',
  year: 'Año',
  number: 'Número',
  catalogNumber: 'N.º de catálogo',
}

export function searchFieldText(lp, field, collectionName) {
  if (field === 'lps') return catalogText(lp, collectionName)
  if (field === 'title' || field === 'composer') {
    // Las palabras de la consulta deben coincidir en la misma pista.
    return Array.isArray(lp.tracks) ? lp.tracks.map(track => normalizeSearch(track?.[field])) : []
  }
  return normalizeSearch(lp[field])
}

export function searchPredicate(term) {
  const words = normalizeSearch(term).split(/\s+/).filter(Boolean)
  const matches = text => words.every(word => text.includes(word))
  return text => !words.length || (Array.isArray(text) ? text.some(matches) : matches(text))
}
