export const suggestionKey = value => String(value ?? '')
  .trim().replace(/\s+/g, ' ').toLocaleLowerCase('es')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')

// Conserva la escritura más usada sin cambiar los registros originales.
export function rankedTerms(records, field) {
  const groups = new Map()
  for (const record of records) {
    let value = String(record[field] ?? '').trim().replace(/\s+/g, ' ')
    if (!value) continue
    if (field === 'locationColor') {
      if (!/^#[0-9a-f]{6}$/i.test(value)) continue
      value = value.toUpperCase()
    }
    const key = suggestionKey(value)
    if (!groups.has(key)) groups.set(key, { key, value, count: 0, variants: new Map() })
    const group = groups.get(key)
    group.count++
    const uses = (group.variants.get(value) || 0) + 1
    group.variants.set(value, uses)
    if (uses > group.variants.get(group.value)) group.value = value
  }
  return Array.from(groups.values(), ({ key, value, count }) => ({ key, value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'es'))
}
