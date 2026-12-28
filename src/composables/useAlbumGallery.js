import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import gsap from 'gsap'
import { galleryConfig as cfg } from '../config/albumGalleryConfig'
import { useInertia } from './useInertia'

export function useAlbumGallery(itemsRef, opts = {}) {
  const viewportRef = ref(null)
  const stageRef = ref(null)

  // Los extremos -1 y total solo existen en el recorrido, nunca en el catálogo.
  const scrollPosition = ref(-1)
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
  const minScroll = -1
  const maxScroll = computed(() => total.value)

  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)) }

  function updateSize() {
    const w = viewportRef.value?.clientWidth || window.innerWidth || 1200
    viewportWidth.value = w
    coverSize.value = w < 640 ? Math.min(cfg.coverSizeMobile, w - 32) : cfg.coverSizeDesktop
  }

  function setScroll(v) {
    scrollPosition.value = clamp(v, minScroll, maxScroll.value)
  }
  function setExpansion(v) {
    expansionProgress.value = clamp(v, cfg.minExpansion, cfg.maxExpansion)
  }

  // Continuous transform per item (no hard centered-front coverflow)
  function getAlbumTransform(index) {
    const distance = index - scrollPosition.value
    const abs = Math.abs(distance)
    const expansion = expansionProgress.value
    // Rotation mapping (continuous):
    // expansion=0 => all spines face viewer (-90)
    // expansion=1 => center is spine (-90), right side reveals FRONT (toward 0), left side reveals BACK (toward -180)
    // This makes both front and back covers visible while browsing.
    const baseSpine = -90
    const maxTurn = 95 // degrees from spine toward front/back (shows front on right, back on left)
    const turn = Math.tanh(distance * 0.78) * maxTurn * expansion
    const rotateY = baseSpine + turn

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

    return { y, z, rotateY, rotateZ, scale, zIndex, opacity, distance, abs }
  }

  function getVisibleRange() {
    const extra = cfg.visibleBuffer
    const center = Math.round(scrollPosition.value)
    const start = clamp(center - extra - 8, minScroll, maxScroll.value)
    const end = clamp(center + extra + 8, minScroll, maxScroll.value)
    return { start, end }
  }

  // Cada esquina se proyecta en pantalla como (x + dx) * factor.
  // Resolvemos también la operación inversa para alinear un borde con el vecino.
  function projectedEdges(t) {
    const yaw = t.rotateY * Math.PI / 180
    const tilt = t.rotateZ * Math.PI / 180
    const half = coverSize.value * t.scale / 2
    const width = half * (Math.abs(Math.cos(tilt)) + Math.abs(Math.sin(tilt)))
    const depth = cfg.albumThickness / 2
    const corners = []
    for (const u of [-width, width]) {
      for (const v of [-depth, depth]) {
        const dx = u * Math.cos(yaw) + v * Math.sin(yaw)
        const z = t.z - u * Math.sin(yaw) + v * Math.cos(yaw)
        corners.push({ dx, factor: cfg.perspective / (cfg.perspective - z) })
      }
    }
    return {
      left: x => Math.min(...corners.map(c => (x + c.dx) * c.factor)),
      right: x => Math.max(...corners.map(c => (x + c.dx) * c.factor)),
      alignLeft: edge => Math.max(...corners.map(c => edge / c.factor - c.dx)),
      alignRight: edge => Math.min(...corners.map(c => edge / c.factor - c.dx))
    }
  }

  const visibleItems = computed(() => {
    const list = itemsRef.value || []
    if (!list.length) return []
    const { start, end } = getVisibleRange()
    const out = []
    for (let i = start; i <= end; i++) {
      out.push({ item: list[i], index: i, transform: getAlbumTransform(i) })
    }
    const edges = out.map(entry => projectedEdges(entry.transform))
    const gap = cfg.compactGap + (cfg.expandedGap - cfg.compactGap) * expansionProgress.value
    // Los dos extremos participan en la perspectiva y el espaciado igual que
    // los discos reales. Solo se excluyen al entregar los elementos a la vista.
    const position = clamp(scrollPosition.value, minScroll, maxScroll.value)
    const pivot = Math.floor(position) - start
    const fraction = position - Math.floor(position)

    // En pantallas estrechas, mueve el foco virtual lo justo para que quepa
    // el disco vecino completo. Los lomos reales siempre pasan por el centro.
    function focusX(i) {
      const index = start + i
      const limit = viewportWidth.value / 2 - 12
      if (index === minScroll) {
        const first = edges[i + 1]
        const left = first.left(first.alignRight(limit))
        return Math.min(0, edges[i].alignRight(left - gap))
      }
      if (index === maxScroll.value) {
        const last = edges[i - 1]
        const right = last.right(last.alignLeft(-limit))
        return Math.max(0, edges[i].alignLeft(right + gap))
      }
      return 0
    }

    const offset = focusX(pivot)
    const next = edges[pivot + 1]
    const target = next ? edges[pivot].alignRight(next.left(focusX(pivot + 1)) - gap) : offset
    out[pivot].transform.x = offset + (target - offset) * fraction

    // Coloca los discos desde el foco hacia ambos lados, sin acumular solapamientos.
    for (let i = pivot + 1; i < out.length; i++) {
      const edge = edges[i - 1].right(out[i - 1].transform.x)
      out[i].transform.x = edges[i].alignLeft(edge + gap)
    }
    for (let i = pivot - 1; i >= 0; i--) {
      const edge = edges[i + 1].left(out[i + 1].transform.x)
      out[i].transform.x = edges[i].alignRight(edge - gap)
    }
    return out.filter(entry => entry.index >= 0 && entry.index < list.length)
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
    const target = clamp(Math.round(scrollPosition.value), minScroll, maxScroll.value)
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
          gsap.to(scrollPosition, { value: clamp(tapIndex, minScroll, maxScroll.value), duration: 0.25, ease: 'power2.out' })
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
          min: minScroll,
          max: maxScroll.value,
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
    if (e.defaultPrevented || e.target?.closest?.('input, select, textarea, [contenteditable]')) return
    if (e.key === 'ArrowRight') { e.preventDefault(); inertia.stop(); gsap.to(scrollPosition, { value: clamp(scrollPosition.value + 1, minScroll, maxScroll.value), duration: 0.25 }); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); inertia.stop(); gsap.to(scrollPosition, { value: clamp(scrollPosition.value - 1, minScroll, maxScroll.value), duration: 0.25 }); }
    if (e.key === 'Escape') selectedAlbum.value = null
  }

  function selectAlbum(item, index) {
    // ignore if it was a drag gesture
    if (isPinching.value) return
    // if dragMoved is true this was a drag; allow small false positives only when no movement happened
    if (dragMoved.value && drag.moved) return
    gsap.to(scrollPosition, { value: clamp(index, minScroll, maxScroll.value), duration: 0.25, ease: 'power2.out' })
    selectedAlbum.value = item
  }
  function closeDetail() { selectedAlbum.value = null }

  // Un cambio de orden puede sustituir todos los lomos sin cambiar el total.
  watch(itemsRef, () => {
    inertia.stop()
    gsap.killTweensOf(scrollPosition)
    window.clearTimeout(onWheel._t)
    scrollPosition.value = minScroll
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
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onWheel,
    selectAlbum,
    closeDetail
  }
}

