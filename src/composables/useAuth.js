import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useAuthStore } from '@/stores/auth'

export function useAuth() {
  const store = useAuthStore()
  const { user, initializing } = storeToRefs(store)
  return { user, authReady: computed(() => !initializing.value), login: store.signIn, logout: store.logout }
}
