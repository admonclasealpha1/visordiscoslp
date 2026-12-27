import { formats as catalogFormats } from '@/services/lpFields'
import { computed, ref } from 'vue'
import { presentCatalog } from '@/services/preferences'
import { useAuthStore } from '@/stores/auth'
import { fetchAllLps } from '../services/lpsService'

export function useLps() {
  const session = useAuthStore()
  const records = ref([])
  const items = computed(() => presentCatalog(records.value, session.preferences))
  const loading = ref(false)
  const error = ref('')
  let generation = 0

  async function load(owner = {}) {
    const current = ++generation
    records.value = []
    error.value = ''
    loading.value = !!owner.uid
    if (!owner.uid) return
    try {
      const result = await fetchAllLps(owner)
      if (current === generation) records.value = result
    } catch (e) {
      if (current !== generation) return
      console.error(e)
      const msg = (e?.code === 'permission-denied' || e?.code === 'firestore/permission-denied' || (e?.message||'').toLowerCase().includes('missing or insufficient permissions'))
        ? 'No tienes permisos para leer la colección de esta cuenta (reglas de Firestore).'
        : 'No se pudo cargar la colección. Verifica la conexión o los permisos de lectura.'
      error.value = msg
      records.value = []
    } finally {
      if (current === generation) loading.value = false
    }
  }

  const formats = computed(() => {
    // Formatos unificados (el usuario normaliza la BD a estos 3)
    const base = catalogFormats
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
