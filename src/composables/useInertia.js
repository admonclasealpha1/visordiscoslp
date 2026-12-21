import { ref } from 'vue'
import { galleryConfig as cfg } from '../config/albumGalleryConfig'

export function useInertia() {
  const rafId = ref(0)

  function stop() {
    if (rafId.value) {
      cancelAnimationFrame(rafId.value)
      rafId.value = 0
    }
  }

  function start({ getPosition, setPosition, getVelocity, setVelocity, min = -Infinity, max = Infinity, onEnd }) {
    stop()
    const tick = () => {
      let v = getVelocity()
      let p = getPosition() + v
      // soft bounds resistance
      if (p < min) {
        p = min + (p - min) * 0.35
        v *= 0.5
      } else if (p > max) {
        p = max + (p - max) * 0.35
        v *= 0.5
      }
      v *= cfg.friction
      setPosition(p)
      setVelocity(v)
      if (Math.abs(v) < cfg.minVelocity) {
        rafId.value = 0
        setVelocity(0)
        onEnd?.()
        return
      }
      rafId.value = requestAnimationFrame(tick)
    }
    rafId.value = requestAnimationFrame(tick)
  }

  return { start, stop }
}
