const clean = value => String(value ?? '').trim()
const key = value => clean(value).toLocaleLowerCase('es')

export function summarize(records) {
  const distinct = field => new Set(records.map(lp => key(lp[field])).filter(Boolean)).size
  return {
    Discos: records.length,
    Artistas: distinct('artist'),
    Sellos: distinct('label'),
    Formatos: distinct('format'),
    Países: distinct('country'),
  }
}

function decade(year) {
  const text = clean(year)
  return /^[1-9]\d{3}$/.test(text) ? text.slice(0, 3) + '0' : ''
}

export function distribution(records, field) {
  const groups = new Map()
  for (const lp of records) {
    const label = (field === 'decade' ? decade(lp.year) : clean(lp[field])) || 'Sin definir'
    const id = key(label)
    if (!groups.has(id)) groups.set(id, { label, count: 0 })
    groups.get(id).count++
  }
  return [...groups.values()].sort((a, b) =>
    (field === 'decade' ? 0 : b.count - a.count) || a.label.localeCompare(b.label, 'es'))
}
