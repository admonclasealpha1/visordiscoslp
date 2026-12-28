// El índice usa el identificador de acceso de la biblioteca para los discos compartidos.
export function semanticRecord(row, uid) {
  const source = row.sourceOwnerUid
  const shared = Boolean(row.isShared || row.lpId?.startsWith('shared__') || (source && source !== uid))
  const sourceId = row.sourceLpId || row.lpId
  const lpId = shared && source && sourceId && !row.lpId?.startsWith('shared__')
    ? `shared__${source}__${sourceId}` : row.lpId
  return { ...row, lpId, isShared: shared }
}

export async function completeResults(rows, { uid, catalog, fetchById, showShared }) {
  const cache = new Map(catalog.map(lp => [lp.id, lp]))
  const pending = new Map()
  return Promise.all(rows.map(async row => {
    const result = semanticRecord(row, uid)
    const id = result.lpId
    if (!id || (result.isShared && !showShared)) return result
    let lp = cache.get(id)
    if (!lp && (result.number == null || result.locationColor == null || result.collectionName == null)) {
      if (!pending.has(id)) pending.set(id, fetchById(id).catch(() => null))
      lp = await pending.get(id)
    }
    if (lp) {
      for (const key of ['number', 'locationColor', 'collectionName', 'createdAt', 'genre', 'subgenre', 'format']) {
        if (lp[key] != null) result[key] = lp[key]
      }
    }
    return result
  }))
}
