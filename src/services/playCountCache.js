// Only cache totals, never the user's play history. Concurrent readers share a request.
export function createPlayCountCache(fetchCount, ttl = 5 * 60 * 1000) {
  const entries = new Map()
  let owner
  function clear() {
    owner = undefined
    entries.clear()
  }
  function invalidate(uid, lpId) {
    if (uid === owner) entries.delete(lpId)
  }
  function read(uid, lpId) {
    if (owner !== uid) {
      clear()
      owner = uid
    }
    const current = entries.get(lpId)
    if (current && current.expires > Date.now()) return current.promise

    const entry = { expires: Infinity }
    entry.promise = fetchCount(uid, lpId).then(count => {
      entry.expires = Date.now() + ttl
      return count
    }).catch(error => {
      if (entries.get(lpId) === entry) entries.delete(lpId)
      throw error
    })
    entries.set(lpId, entry)
    return entry.promise
  }
  return { read, invalidate, clear }
}
