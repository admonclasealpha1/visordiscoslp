import { computed, ref } from 'vue'
import { fetchAllLps } from '../services/lpsService'

const items = ref([])
const loading = ref(false)
const error = ref('')
const loadedOwnerUid = ref('')

export function useLps() {
  async function load(force = false, owner = {}) {
    const ownerUid = owner?.uid || ''
    if (!ownerUid) {
      items.value = []
      loadedOwnerUid.value = ''
      error.value = ''
      loading.value = false
      return
    }
    if (loadedOwnerUid.value === ownerUid && !force) return
    loading.value = true
    error.value = ''
    try {
      items.value = await fetchAllLps({ uid: ownerUid, email: owner.email || '' })
      loadedOwnerUid.value = ownerUid
    } catch (e) {
      console.error(e)
      const msg = (e?.code === 'permission-denied' || e?.code === 'firestore/permission-denied' || (e?.message||'').toLowerCase().includes('missing or insufficient permissions'))
        ? 'No tienes permisos para leer la colección de esta cuenta (reglas de Firestore).'
        : 'No se pudo cargar la colección. Verifica la conexión o los permisos de lectura.'
      error.value = msg
      items.value = []
      loadedOwnerUid.value = ''
    } finally {
      loading.value = false
    }
  }

  const formats = computed(() => {
    // Formatos unificados (el usuario normaliza la BD a estos 3)
    const base = ['Vinilo Long Play', 'Cassette', 'CD']
    const present = new Set(items.value.map(i => i.format).filter(Boolean))
    const out = base.filter(f => present.has(f))
    // Si aún quedan valores sin normalizar mientras se corrige la BD, los mostramos al final
    for (const f of Array.from(present).sort((a,b)=>a.localeCompare(b,'es'))) {
      if (!out.includes(f)) out.push(f)
    }
    return out
  })

  const genres = computed(() => {
    const set = new Set(items.value.map(i => i.genre).filter(Boolean))
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'))
  })

  const artists = computed(() => {
    const set = new Set(items.value.map(i => i.artist).filter(Boolean))
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'))
  })

  return { items, loading, error, load, formats, genres, artists }
}
