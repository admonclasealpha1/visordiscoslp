import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import gsap from 'gsap'
import { galleryConfig as cfg } from '../config/albumGalleryConfig'
import { useInertia } from './useInertia'

export function useAlbumGallery(itemsRef, opts = {}) {
  const viewportRef = ref(null)
  const stageRef = ref(null)

  const scrollPosition = ref(0) // inicia en el primer disco
  const expansionProgress = ref(0.5) // apertura por defecto al 50%
  const velocity = ref(0)
  const selectedAlbum = ref(null)
  const isDragging = ref(false)
  const isPinching = ref(false)
  const dragMoved = ref(false)

  const viewportWidth = ref(1200)
  const coverSize = ref(cfg.coverSizeDesktop)

  const pointers = new Map()
  const drag = reactive({
    active: false,
    pointerId: null,
    startX: 0,
    startScroll: 0,
    lastX: 0,
    lastT: 0,
    moved: false,
    downOnAlbum: false,
    downIndex: null,
    downItemId: null
  })
  const pinch = reactive({
    active: false,
    startDist: 0,
    startExpansion: 0,
    lastDist: 0
  })

  const inertia = useInertia()
  let resizeObs = null

  const total = computed(() => itemsRef.value?.length || 0)
  const minScroll = computed(() => 0)
  const maxScroll = computed(() => Math.max(0, total.value - 1))

  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)) }

  function updateSize() {
    const w = viewportRef.value?.clientWidth || window.innerWidth || 1200
    viewportWidth.value = w
    coverSize.value = w < 640 ? cfg.coverSizeMobile : cfg.coverSizeDesktop
  }

  function setScroll(v) {
    // margen dinámico: en apertura baja el lomo ocupa más "aire" visual
    const margin = 0.25 + (1 - expansionProgress.value) * 0.9
    scrollPosition.value = clamp(v, minScroll.value - margin, maxScroll.value + margin)
  }
  function setExpansion(v) {
    expansionProgress.value = clamp(v, cfg.minExpansion, cfg.maxExpansion)
  }

  // Continuous transform per item (no hard centered-front coverflow)
  function getAlbumTransform(index) {
    const distance = index - scrollPosition.value
    const abs = Math.abs(distance)
    const expansion = expansionProgress.value
    const compactSpacing = cfg.compactSpacing
    const expandedSpacing = cfg.expandedSpacing
    const spacing = compactSpacing + (expandedSpacing - compactSpacing) * expansion

    // Offset inicial para que el primer disco sea visible (en estante el lomo queda muy a la izquierda)
    const baseOffset = (1 - expansion) * (coverSize.value * 0.42) + coverSize.value * 0.18
    // horizontal spread
    const x = distance * spacing + baseOffset

    // Rotation mapping (continuous):
    // expansion=0 => all spines face viewer (-90)
    // expansion=1 => center is spine (-90), right side reveals FRONT (toward 0), left side reveals BACK (toward -180)
    // This makes both front and back covers visible while browsing.
    const baseSpine = -90
    const maxTurn = 95 // degrees from spine toward front/back (shows front on right, back on left)
    const turn = Math.tanh(distance * 0.78) * maxTurn * expansion
    // keep center on spine a bit longer for realism
    const centerHold = (1 - Math.min(abs, 1)) * 6 * expansion * (distance >= 0 ? 1 : -1)
    const rotateY = baseSpine + turn + centerHold

    // depth: push side items back, keep center closer
    const z = -abs * (cfg.compactDepthFactor + (cfg.depthFactor - cfg.compactDepthFactor) * expansion)

    // slight arc + vertical grounding
    const y = Math.min(abs * abs * 2.0, 24) * expansion
    const rotateZ = clamp(-distance * 0.7 * expansion, -4, 4)

    // scale: compact slightly smaller, center a bit larger when expanded
    const scale = 0.92 + (1 - Math.min(abs, 3) / 3) * (0.1 * expansion)

    // visual emphasis
    const zIndex = 1000 - Math.round(abs * 10)
    const opacity = abs > (cfg.visibleBuffer + 10) ? 0 : 1

    return { x, y, z, rotateY, rotateZ, scale, zIndex, opacity, distance, abs }
  }

  function getVisibleRange() {
    const extra = cfg.visibleBuffer
    const center = Math.round(scrollPosition.value)
    const start = clamp(center - extra - 8, 0, Math.max(0, total.value - 1))
    const end = clamp(center + extra + 8, 0, Math.max(0, total.value - 1))
    return { start, end }
  }

  const visibleItems = computed(() => {
    const list = itemsRef.value || []
    if (!list.length) return []
    const { start, end } = getVisibleRange()
    const out = []
    for (let i = start; i <= end; i++) {
      if (list[i]) out.push({ item: list[i], index: i, transform: getAlbumTransform(i) })
    }
    return out
  })

  function pointerDistance() {
    const pts = Array.from(pointers.values())
    if (pts.length < 2) return 0
    return Math.hypot(pts[0].clientX - pts[1].clientX, pts[0].clientY - pts[1].clientY)
  }

  function onPointerDown(e) {
    if (!viewportRef.value) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const hitAlbum = e.target?.closest?.('.album3d')
    viewportRef.value.setPointerCapture?.(e.pointerId)
    pointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY, pointerType: e.pointerType })
    inertia.stop()
    velocity.value = 0
    dragMoved.value = false
    drag.moved = false

    if (pointers.size === 1) {
      drag.active = true
      drag.pointerId = e.pointerId
      drag.startX = e.clientX
      drag.lastX = e.clientX
      drag.lastT = performance.now()
      drag.startScroll = scrollPosition.value
      drag.moved = false
      dragMoved.value = false
      drag.downOnAlbum = !!hitAlbum
      drag.downIndex = hitAlbum ? Number(hitAlbum.dataset.index) : null
      isDragging.value = true
    } else if (pointers.size === 2) {
      // switch to pinch (recalculate reference to avoid jumps)
      drag.active = false
      isDragging.value = false
      isPinching.value = true
      pinch.active = true
      pinch.startDist = pointerDistance()
      pinch.lastDist = pinch.startDist
      pinch.startExpansion = expansionProgress.value
      drag.downOnAlbum = false
      drag.downIndex = null
    }
  }

  function onPointerMove(e) {
    if (!pointers.has(e.pointerId)) return
    pointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY, pointerType: e.pointerType })

    if (isPinching.value && pointers.size >= 2) {
      const d = pointerDistance() || pinch.startDist || 1
      const delta = d - pinch.startDist
      setExpansion(pinch.startExpansion + delta * cfg.pinchSensitivity)
      pinch.lastDist = d
      return
    }

    if (drag.active && drag.pointerId === e.pointerId && pointers.size === 1) {
      const dx = e.clientX - drag.startX
      if (Math.abs(dx) > 6) { drag.moved = true; dragMoved.value = true }
      const w = viewportWidth.value || 1
      // drag right -> move to previous items
      const deltaIndex = -(dx / (coverSize.value * 0.75)) * cfg.dragSensitivity
      setScroll(drag.startScroll + deltaIndex)

      const now = performance.now()
      const dt = Math.max(8, now - drag.lastT)
      const instDx = e.clientX - drag.lastX
      const instVelIndex = -(instDx / (coverSize.value * 0.75)) * cfg.dragSensitivity
      // smooth velocity
      velocity.value = velocity.value * 0.7 + (instVelIndex * (16 / dt) * 8 * cfg.velocityScale) * 0.3
      drag.lastX = e.clientX
      drag.lastT = now
    }
  }

  function settleScroll() {
    const target = clamp(Math.round(scrollPosition.value), minScroll.value, maxScroll.value)
    gsap.to(scrollPosition, {
      value: target,
      duration: cfg.snapDuration,
      ease: 'power2.out',
      overwrite: true
    })
  }

  function onPointerUp(e) {
    pointers.delete(e.pointerId)

    if (isPinching.value) {
      if (pointers.size < 2) {
        isPinching.value = false
        pinch.active = false
        // if one pointer remains, continue dragging from current point
        if (pointers.size === 1) {
          const remaining = Array.from(pointers.entries())[0]
          drag.active = true
          drag.pointerId = remaining[0]
          drag.startX = remaining[1].clientX
          drag.lastX = remaining[1].clientX
          drag.lastT = performance.now()
          drag.startScroll = scrollPosition.value
          drag.moved = false
          dragMoved.value = false
          isDragging.value = true
        } else {
          drag.downOnAlbum = false
          drag.downIndex = null
        }
      }
      return
    }

    if (drag.active && drag.pointerId === e.pointerId) {
      const wasMoved = drag.moved
      const wasTapOnAlbum = drag.downOnAlbum && !wasMoved && !isPinching.value
      const tapIndex = drag.downIndex
      drag.active = false
      isDragging.value = false
      drag.downOnAlbum = false
      drag.downIndex = null
      // reset moved flag after click event window
      setTimeout(() => { dragMoved.value = false; drag.moved = false }, 0)

      // Tap/click anywhere on album opens detail (not just a tiny spot)
      if (wasTapOnAlbum && Number.isFinite(tapIndex)) {
        const item = (itemsRef.value || [])[tapIndex]
        if (item) {
          gsap.to(scrollPosition, { value: clamp(tapIndex, minScroll.value, maxScroll.value), duration: 0.25, ease: 'power2.out' })
          selectedAlbum.value = item
          opts.onSelect?.(item, tapIndex)
        }
        return
      }

      // inertia
      if (wasMoved && Math.abs(velocity.value) > 0.01) {
        const v0 = clamp(velocity.value, -2.2, 2.2)
        velocity.value = v0
        inertia.start({
          getPosition: () => scrollPosition.value,
          setPosition: (v) => setScroll(v),
          getVelocity: () => velocity.value,
          setVelocity: (v) => { velocity.value = v },
          min: minScroll.value - 0.45,
          max: maxScroll.value + 0.45,
          onEnd: settleScroll
        })
      } else if (wasMoved) {
        settleScroll()
      }
    }
  }

  function onWheel(e) {
    if (!viewportRef.value) return
    // Ctrl/cmd + wheel controls expansion (desktop)
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault()
      setExpansion(expansionProgress.value + (-e.deltaY * cfg.wheelZoomSensitivity))
      return
    }
    // horizontal navigation
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    if (Math.abs(delta) < 1) return
    e.preventDefault()
    inertia.stop()
    setScroll(scrollPosition.value + (delta * cfg.wheelScrollSensitivity) / (coverSize.value * 0.6))
    // settle after wheel pauses
    window.clearTimeout(onWheel._t)
    onWheel._t = window.setTimeout(() => settleScroll(), 120)
  }

  function onKeydown(e) {
    if (e.key === 'ArrowRight') { e.preventDefault(); inertia.stop(); gsap.to(scrollPosition, { value: clamp(scrollPosition.value + 1, minScroll.value, maxScroll.value), duration: 0.25 }); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); inertia.stop(); gsap.to(scrollPosition, { value: clamp(scrollPosition.value - 1, minScroll.value, maxScroll.value), duration: 0.25 }); }
    if (e.key === 'Escape') selectedAlbum.value = null
  }

  function selectAlbum(item, index) {
    // ignore if it was a drag gesture
    if (isPinching.value) return
    // if dragMoved is true this was a drag; allow small false positives only when no movement happened
    if (dragMoved.value && drag.moved) return
    gsap.to(scrollPosition, { value: clamp(index, minScroll.value, maxScroll.value), duration: 0.25, ease: 'power2.out' })
    selectedAlbum.value = item
  }
  function closeDetail() { selectedAlbum.value = null }

  // Keep scroll in bounds when items/filter changes
  watch(total, (n) => {
    if (scrollPosition.value > Math.max(0, n - 1)) scrollPosition.value = Math.max(0, n - 1)
  })

  function bindWheel() {
    const el = viewportRef.value
    if (!el) return
    el.addEventListener('wheel', onWheel, { passive: false })
  }
  function unbindWheel() {
    const el = viewportRef.value
    if (!el) return
    el.removeEventListener('wheel', onWheel)
  }

  onMounted(() => {
    updateSize()
    window.addEventListener('keydown', onKeydown)
    bindWheel()
    if ('ResizeObserver' in window && viewportRef.value) {
      resizeObs = new ResizeObserver(() => updateSize())
      resizeObs.observe(viewportRef.value)
    } else {
      window.addEventListener('resize', updateSize)
    }
  })

  onBeforeUnmount(() => {
    inertia.stop()
    window.removeEventListener('keydown', onKeydown)
    window.removeEventListener('resize', updateSize)
    unbindWheel()
    if (resizeObs && viewportRef.value) resizeObs.disconnect()
    window.clearTimeout(onWheel._t)
  })

  return {
    viewportRef,
    stageRef,
    scrollPosition,
    expansionProgress,
    velocity,
    selectedAlbum,
    isDragging,
    isPinching,
    dragMoved,
    coverSize,
    viewportWidth,
    visibleItems,
    total,
    setExpansion,
    getAlbumTransform,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onWheel,
    selectAlbum,
    closeDetail
  }
}

