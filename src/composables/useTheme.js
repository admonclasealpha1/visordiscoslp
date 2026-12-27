import { computed, readonly, ref } from 'vue'

const key = 'shelf-theme'
const system = window.matchMedia('(prefers-color-scheme: dark)')
const systemDark = ref(system.matches)
const modes = ['light', 'dark', 'system']
const deviceTheme = ref('light')
const accountTheme = ref(null)
const preference = computed(() => accountTheme.value ?? deviceTheme.value)

export function setAccountTheme(mode) {
  accountTheme.value = modes.includes(mode) ? mode : null
}

try {
  const saved = localStorage.getItem(key)
  if (modes.includes(saved)) deviceTheme.value = saved
} catch {
  // Cuando el navegador bloquea el almacenamiento, el tema dura hasta recargar.
}

const theme = computed(() => preference.value === 'system'
  ? (systemDark.value ? 'dark' : 'light')
  : preference.value
)

const followSystem = event => { systemDark.value = event.matches }
system.addEventListener('change', followSystem)
if (import.meta.hot) import.meta.hot.dispose(() => system.removeEventListener('change', followSystem))

function setTheme(mode) {
  if (!modes.includes(mode)) return
  deviceTheme.value = mode
  try {
    localStorage.setItem(key, mode)
  } catch {
    // La selección sigue activa en memoria.
  }
}

function toggleTheme() {
  setTheme(theme.value === 'dark' ? 'light' : 'dark')
}

export function useTheme() {
  return { theme, preference: readonly(preference), setTheme, toggleTheme }
}
