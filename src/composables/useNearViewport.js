import { onBeforeUnmount, onMounted, ref } from 'vue'

// Share one observer across the list and skip rows that disappear during typing.
const callbacks = new Map()
let observer

export function useNearViewport(target, delay, immediate = false) {
  const near = ref(immediate)
  let timer
  let element
  onMounted(() => {
    if (immediate) return
    if (!window.IntersectionObserver) {
      near.value = true
      return
    }
    element = target.value
    observer ??= new IntersectionObserver(entries => {
      for (const entry of entries) callbacks.get(entry.target)?.(entry.isIntersecting)
    }, { rootMargin: '120px 0px' })
    callbacks.set(element, visible => {
      clearTimeout(timer)
      if (visible) timer = setTimeout(() => { near.value = true }, delay)
      else near.value = false
    })
    observer.observe(element)
  })
  onBeforeUnmount(() => {
    clearTimeout(timer)
    if (!element) return
    observer.unobserve(element)
    callbacks.delete(element)
  })
  return near
}
