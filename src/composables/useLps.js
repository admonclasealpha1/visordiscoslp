import { computed, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { fetchAllLps } from '../services/lpsService'

export function useLps() {
  const session = useAuthStore()
  const records = ref([])
  const items = computed(() => records.value.filter(lp => session.preferences.showShared || !lp.isShared))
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

  return { items, loading, error, load }
}
