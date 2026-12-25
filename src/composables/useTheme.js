import { readonly, ref } from 'vue'

const key = 'shelf-theme'
const theme = ref(localStorage.getItem(key) === 'dark' ? 'dark' : 'light')

function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark'
  localStorage.setItem(key, theme.value)
}

export function useTheme() {
  return { theme: readonly(theme), toggleTheme }
}
