<script setup>
import { onMounted, reactive, ref, computed, onBeforeUnmount, nextTick, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useRoute, useRouter } from 'vue-router'
import { useLpStore } from '@/stores/lp'
import { useCollectionStore } from '@/stores/collections'
import { useShareStore } from '@/stores/share'
import { auth } from '@/services/firebase'
import CatalogField from '@/components/CatalogField.vue'
import { rankedTerms } from '@/services/catalogSuggestions'
import PlayCount from '@/components/PlayCount.vue'
import { formats, identifyFormat, normalizeLp } from '@/services/lpFields'
import { extractMetadataFromImages } from '@/services/vision'

const route = useRoute()
const router = useRouter()
const lpStore = useLpStore()
const { catalog: items } = storeToRefs(lpStore)
const fields = ['artist', 'label', 'country', 'vinylColor', 'coverState', 'locationColor']
const suggestions = computed(() => Object.fromEntries(
  fields.map(field => [field, rankedTerms(items.value, field)])
))
const showAllColors = ref(false)
const locationColors = computed(() => {
  const colors = suggestions.value.locationColor
  return showAllColors.value ? colors : colors.slice(0, 8)
})
const collectionStore = useCollectionStore()
const { items: collectionItems, loading: collectionsLoading } = storeToRefs(collectionStore)
const shareStore = useShareStore()

const isNew = computed(() => route.name === 'lp-new')
const lpId = computed(() => (isNew.value ? null : route.params.id))
const currentUserUid = computed(() => auth.currentUser?.uid || '')

const form = reactive({
  number: '',
  album: '',
  artist: '',
  catalogNumber: '',
  country: '',
  edition: '',
  format: '',
  informationSource: '',
  label: '',
  notes: '',
  originalId: '',
  recordState: '',
  coverState: '',
  rpm: '',
  vinylColor: '',
  weight: '',
  year: '',
  genre: '',
  subgenre: '',
  locationCode: '',
  locationColor: '',
  barcode: '',
  matrixRunout: '',
  collectionId: '',
  collectionName: '',
  collectionDiscNumber: '',
  collectionSideInfo: '',
  ownerUid: '',
  ownerEmail: '',
  sharedWithUids: [],
  sharedMembers: [],
  currentHolderUid: '',
  currentHolderEmail: '',
  tracks: [],
})

const existingImages = reactive({
  coverFrontUrl: '',
  coverBackUrl: '',
  sideAUrl: '',
  sideBUrl: '',
})

const imageLabels = {
  coverFrontUrl: 'Carátula frontal',
  coverBackUrl: 'Carátula trasera',
  sideAUrl: 'Lado A (label)',
  sideBUrl: 'Lado B (label)',
}

const files = reactive({
  coverFront: null,
  coverBack: null,
  sideA: null,
  sideB: null,
  innerSleeve: null,
  extraImages: [],
})

const extraImages = ref([])
const buildExtraImageId = () => `extra-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

const recognitionFiles = ref([])
const recognitionItems = ref([])
const recognitionTargets = [
  { value: 'coverFront', label: 'Carátula frontal' },
  { value: 'coverBack', label: 'Carátula trasera' },
  { value: 'innerSleeve', label: 'Carátula interna' },
  { value: 'sideA', label: 'Lado A (label)' },
  { value: 'sideB', label: 'Lado B (label)' },
]
const recognitionTargetLabels = {
  coverFront: 'Carátula frontal',
  coverBack: 'Carátula trasera',
  innerSleeve: 'Carátula interna',
  sideA: 'Lado A (label)',
  sideB: 'Lado B (label)',
}
const buildRecognitionId = (file) => `${file.name}-${file.lastModified}-${file.size}`
const recognizedData = ref(null)
const recognitionLoading = ref(false)
const recognitionError = ref('')
const recognitionCameraError = ref('')
const recognitionCameraActive = ref(false)
const recognitionVideo = ref(null)
let recognitionStream = null
const duplicateMatches = ref([])
const scanningBarcode = ref(false)
const scanError = ref('')
const barcodeVideo = ref(null)

let barcodeStream = null
let scanInterval = null
const uploadCameraActive = ref(false)
const uploadCameraError = ref('')
const uploadVideo = ref(null)
let uploadStream = null
const uploadCameraMode = ref('standard')
const uploadExtraImageId = ref('')
const getUploadVideoEl = () => {
  if (!uploadVideo.value) return null
  return Array.isArray(uploadVideo.value) ? uploadVideo.value[0] || null : uploadVideo.value
}
const editorOpen = ref(false)
const editorImageUrl = ref('')
const editorKey = ref('')
const editorExtraImageId = ref('')
const editorCropMode = ref('square')
const editorMaxSize = ref(1200)
const editorCropSize = ref(70)
const editorCropX = ref(50)
const editorCropY = ref(50)
const editorQuality = ref(0.82)
const editorOutputSize = ref(800)
const previewWidth = ref(0)
const previewHeight = ref(0)
const previewImg = ref(null)
const updatePreviewSize = () => {
  if (previewImg.value) {
    const rect = previewImg.value.getBoundingClientRect()
    previewWidth.value = rect.width || previewImg.value.clientWidth || 0
    previewHeight.value = rect.height || previewImg.value.clientHeight || 0
  }
}

const genreOptions = computed(() => {
  const set = new Set(items.value.map((lp) => lp.genre).filter(Boolean))
  if (form.genre.trimEnd()) set.add(form.genre.trimEnd())
  return Array.from(set)
})
const subgenreOptions = computed(() => {
  const set = new Set(
    items.value
      .filter((lp) => lp.genre === form.genre.trimEnd())
      .map((lp) => lp.subgenre)
      .filter(Boolean)
  )
  if (form.subgenre.trimEnd()) set.add(form.subgenre.trimEnd())
  return Array.from(set)
})
const normalizeLocationPart = (value, fallback) =>
  (value || fallback || '')
    .toString()
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10) || fallback

const sequenceNumber = computed(() => {
  const genre = normalizeLocationPart(form.genre || form.format, 'GEN')
  const sub = normalizeLocationPart(form.subgenre || form.edition, 'SUB')
  const count = items.value.filter((lp) => {
    if (!isNew.value && lp.id === lpId.value) return false
    const lpGenre = normalizeLocationPart(lp.genre || lp.format, 'GEN')
    const lpSubgenre = normalizeLocationPart(lp.subgenre || lp.edition, 'SUB')
    return lpGenre === genre && lpSubgenre === sub
  }).length
  return String(count + 1).padStart(3, '0')
})

const sectionsOpen = reactive({
  recognition: isNew.value,
  general: !isNew.value,
  tracks: false,
  photos: false,
})

const toggleSection = (key) => {
  sectionsOpen[key] = !sectionsOpen[key]
  if (key === 'recognition' && !sectionsOpen.recognition) stopRecognitionCamera()
}
const selectionStyle = computed(() => {
  const minDim = Math.min(previewWidth.value || 0, previewHeight.value || 0)
  const sizePx = (editorCropSize.value / 100) * minDim
  const leftPx = (editorCropX.value / 100) * (previewWidth.value || 0)
  const topPx = (editorCropY.value / 100) * (previewHeight.value || 0)
  return {
    left: `${leftPx}px`,
    top: `${topPx}px`,
    width: `${sizePx}px`,
    height: `${sizePx}px`,
    borderRadius: editorCropMode.value === 'circle' ? '50%' : '10px',
  }
})

const loading = ref(true)
const saving = ref(false)
const error = ref('')
const success = ref('')
const deleting = ref(false)
const deleteOpen = ref(false)
const deleteConfirm = ref('')
const deleteError = ref('')
const imagePreviewSrc = ref('')
const imagePreviewLabel = ref('')
const collectionModalOpen = ref(false)
const collectionError = ref('')
const collectionDraft = reactive({
  name: '',
  expectedCount: '',
  notes: '',
})
const shareModalOpen = ref(false)
const shareEmail = ref('')
const shareError = ref('')
const shareSending = ref(false)
const legacyInnerSleeveUrl = ref('')

const isOwner = computed(() => !form.ownerUid || form.ownerUid === currentUserUid.value)
const sharedMemberOptions = computed(() => {
  const ownerOption = form.ownerUid
    ? [{ uid: form.ownerUid, email: form.ownerEmail || auth.currentUser?.email || 'Propietario' }]
    : []
  const shared = Array.isArray(form.sharedMembers) ? form.sharedMembers : []
  const seen = new Set()
  return [...ownerOption, ...shared].filter((item) => {
    const key = `${item?.uid || ''}:${item?.email || ''}`
    if (!item?.uid || seen.has(key)) return false
    seen.add(key)
    return true
  })
})

const uploadTarget = ref('coverFront')
const removingImageKey = ref('')

let savedPayload = ''
const loadLp = async () => {
  if (isNew.value) {
    loading.value = false
    return
  }
  loading.value = true
  error.value = ''
  try {
    const lp = await lpStore.fetchById(lpId.value)
    const incomingTracks = Array.isArray(lp.tracks) ? lp.tracks : []
    Object.assign(form, {
      number: lp.number || '',
      album: lp.album || '',
      artist: lp.artist || '',
      catalogNumber: lp.catalogNumber || '',
      country: lp.country || '',
      edition: lp.edition || '',
      format: identifyFormat(lp.format) || lp.format || '',
      informationSource: lp.informationSource || '',
      label: lp.label || '',
      notes: lp.notes || '',
      originalId: lp.originalId || '',
      recordState: lp.recordState || '',
      coverState: lp.coverState || '',
      rpm: lp.rpm || '',
      vinylColor: lp.vinylColor || '',
      weight: lp.weight || '',
      year: lp.year || '',
      genre: lp.genre || '',
      subgenre: lp.subgenre || '',
      locationCode: lp.locationCode || '',
      locationColor: lp.locationColor || '',
      barcode: lp.barcode || '',
      matrixRunout: lp.matrixRunout || '',
      collectionId: lp.collectionId || '',
      collectionName: lp.collectionName || '',
      collectionDiscNumber: lp.collectionDiscNumber || '',
      collectionSideInfo: lp.collectionSideInfo || '',
      ownerUid: lp.ownerUid || auth.currentUser?.uid || '',
      ownerEmail: lp.ownerEmail || auth.currentUser?.email || '',
      sharedWithUids: Array.isArray(lp.sharedWithUids) ? lp.sharedWithUids : [],
      sharedMembers: Array.isArray(lp.sharedMembers) ? lp.sharedMembers : [],
      currentHolderUid: lp.currentHolderUid || lp.ownerUid || auth.currentUser?.uid || '',
      currentHolderEmail: lp.currentHolderEmail || lp.ownerEmail || auth.currentUser?.email || '',
      tracks: ensureTrackIds(incomingTracks),
    })
    Object.assign(existingImages, {
      coverFrontUrl: lp.coverFrontUrl || lp.coverImageUrl || '',
      coverBackUrl: lp.coverBackUrl || '',
      sideAUrl: lp.sideAUrl || '',
      sideBUrl: lp.sideBUrl || '',
    })
    legacyInnerSleeveUrl.value = lp.innerSleeveUrl || ''
    extraImages.value = (Array.isArray(lp.extraImages) ? lp.extraImages : []).map((image, index) => ({
      id: image?.id || `${lp.id || 'lp'}-extra-${index}`,
      name: image?.name || '',
      url: image?.url || '',
      file: null,
      previewUrl: '',
    }))
    await nextTick()
    savedPayload = JSON.stringify(buildPayload())
  } catch (err) {
    error.value = err.message || 'No se pudo cargar el LP.'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  lpStore.ensureCatalog().catch(() => {
    console.warn('No se pudieron cargar las sugerencias del catálogo.')
  })
  if (!collectionItems.value.length) {
    collectionStore.fetchAll()
  }
  loadLp()
})
onBeforeUnmount(() => {
  recognitionItems.value.forEach((item) => {
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
  })
  extraImages.value.forEach((item) => {
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
  })
  stopBarcodeScan()
  stopRecognitionCamera()
  stopUploadCamera()
  closeEditor()
})

const onFileChange = (event, key) => {
  const file = event.target.files?.[0]
  files[key] = file || null
}

const onRecognitionFileChange = (event) => {
  const files = Array.from(event.target.files || [])
  recognitionFiles.value = files
  recognitionError.value = ''
}

const syncRecognitionItems = (nextFiles) => {
  const prev = new Map(recognitionItems.value.map((item) => [item.id, item]))
  const next = []
  nextFiles.forEach((file) => {
    const id = buildRecognitionId(file)
    const existing = prev.get(id)
    if (existing) {
      next.push({ ...existing, file })
      prev.delete(id)
      return
    }
    next.push({
      id,
      file,
      previewUrl: URL.createObjectURL(file),
      target: '',
    })
  })
  prev.forEach((item) => {
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
  })
  recognitionItems.value = next
}

const assignRecognitionPhoto = (item) => {
  if (!item?.file) return
  if (!item.target) {
    recognitionError.value = 'Selecciona el tipo de foto antes de asignar.'
    return
  }
  files[item.target] = item.file
  recognitionError.value = ''
  success.value = `Imagen asignada a ${recognitionTargetLabels[item.target] || item.target}. Guarda para subir.`
}

const assignAllRecognition = () => {
  const selected = recognitionItems.value.filter((item) => item.file && item.target)
  if (!selected.length) {
    recognitionError.value = 'Selecciona el tipo de foto para al menos una imagen.'
    return
  }
  selected.forEach((item) => {
    files[item.target] = item.file
  })
  recognitionError.value = ''
  success.value = `Asignadas ${selected.length} imágenes a Fotografías. Guarda para subir.`
}

const normalizeRecognitionRole = (value) => {
  const text = (value || '').toString().toLowerCase()
  if (!text) return ''
  if (['coverfront', 'front', 'front cover', 'caratula frontal', 'caratula', 'portada'].includes(text)) {
    return 'coverFront'
  }
  if (['coverback', 'back', 'back cover', 'contraportada', 'caratula trasera'].includes(text)) {
    return 'coverBack'
  }
  if (['sidea', 'side a', 'lado a', 'label a', 'label side a'].includes(text)) {
    return 'sideA'
  }
  if (['sideb', 'side b', 'lado b', 'label b', 'label side b'].includes(text)) {
    return 'sideB'
  }
  if (['innersleeve', 'inner sleeve', 'insert', 'caratula interna', 'interna'].includes(text)) {
    return 'innerSleeve'
  }
  const compact = text.replace(/\s+/g, '')
  if (compact === 'coverfront') return 'coverFront'
  if (compact === 'coverback') return 'coverBack'
  if (compact === 'sidea') return 'sideA'
  if (compact === 'sideb') return 'sideB'
  if (compact === 'innersleeve') return 'innerSleeve'
  if (text.includes('side a') || text.includes('lado a')) return 'sideA'
  if (text.includes('side b') || text.includes('lado b')) return 'sideB'
  if (text.includes('front') || text.includes('portada') || text.includes('caratula frontal')) return 'coverFront'
  if (text.includes('back') || text.includes('contraportada') || text.includes('caratula trasera')) return 'coverBack'
  if (text.includes('inner') || text.includes('interna')) return 'innerSleeve'
  return ''
}

const applyImageRoleSuggestions = (data) => {
  const roles = Array.isArray(data?.imageRoles) ? data.imageRoles : []
  if (!roles.length) return 0
  let assigned = 0
  roles.forEach((entry, fallbackIndex) => {
    const rawIndex = entry?.index
    const parsedIndex = Number.isFinite(rawIndex) ? rawIndex : Number.isFinite(Number(rawIndex)) ? Number(rawIndex) : null
    const index = parsedIndex ?? fallbackIndex
    const role = normalizeRecognitionRole(entry?.role || entry?.label || entry?.type || entry?.name)
    if (!role || role === 'unknown') return
    const item = recognitionItems.value[index]
    if (!item || item.target) return
    const confidence = Number.isFinite(entry?.confidence) ? entry.confidence : 1
    if (confidence < 0.45) return
    item.target = role
    assigned += 1
  })
  return assigned
}

const stopRecognitionCamera = () => {
  recognitionCameraActive.value = false
  if (recognitionVideo.value) {
    recognitionVideo.value.pause()
    recognitionVideo.value.srcObject = null
  }
  if (recognitionStream) {
    recognitionStream.getTracks().forEach((t) => t.stop())
    recognitionStream = null
  }
}

const stopUploadCamera = ({ resetMode = true } = {}) => {
  uploadCameraActive.value = false
  if (resetMode) {
    uploadCameraMode.value = 'standard'
    uploadExtraImageId.value = ''
  }
  const videoEl = getUploadVideoEl()
  if (videoEl) {
    videoEl.pause()
    videoEl.srcObject = null
  }
  if (uploadStream) {
    uploadStream.getTracks().forEach((t) => t.stop())
    uploadStream = null
  }
}

const startRecognitionCamera = async () => {
  recognitionCameraError.value = ''
  stopRecognitionCamera()
  try {
    recognitionCameraActive.value = true
    await nextTick()
    recognitionStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
      audio: false,
    })
    if (!recognitionVideo.value) throw new Error('No se pudo iniciar cámara.')
    recognitionVideo.value.srcObject = recognitionStream
    await recognitionVideo.value.play()
  } catch (err) {
    recognitionCameraError.value = err.message || 'No se pudo acceder a la cámara.'
    stopRecognitionCamera()
  }
}

const captureRecognitionFrame = async () => {
  if (!recognitionVideo.value || !recognitionCameraActive.value) {
    recognitionCameraError.value = 'Activa la cámara antes de capturar.'
    return
  }
  const videoEl = recognitionVideo.value
  const canvas = document.createElement('canvas')
  const maxDim = 640
  const size = Math.min(videoEl.videoWidth, videoEl.videoHeight)
  const scale = Math.min(1, maxDim / size)
  const target = Math.round(size * scale)
  const cx = videoEl.videoWidth / 2
  const cy = videoEl.videoHeight / 2
  const half = target / 2 / scale
  const sx = Math.max(0, cx - half)
  const sy = Math.max(0, cy - half)
  canvas.width = target
  canvas.height = target
  const ctx = canvas.getContext('2d')
  ctx.drawImage(videoEl, sx, sy, half * 2, half * 2, 0, 0, target, target)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.5))
  if (blob) {
    const file = new File([blob], `captura-${Date.now()}.jpg`, { type: 'image/jpeg' })
    recognitionFiles.value = [...recognitionFiles.value, file]
    success.value = 'Foto capturada. Puedes capturar más o pulsar "Leer con IA".'
  }
  stopRecognitionCamera()
}

const startUploadCamera = async () => {
  uploadCameraMode.value = 'standard'
  uploadExtraImageId.value = ''
  await startUploadCameraInternal()
}

const startUploadCameraForExtra = async (itemId) => {
  uploadCameraMode.value = 'extra'
  uploadExtraImageId.value = itemId
  await startUploadCameraInternal()
}

const startUploadCameraInternal = async () => {
  uploadCameraError.value = ''
  stopUploadCamera({ resetMode: false })
  try {
    uploadCameraActive.value = true
    await nextTick()
    uploadStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
      audio: false,
    })
    const videoEl = getUploadVideoEl()
    if (!videoEl) throw new Error('No se pudo iniciar cámara.')
    videoEl.srcObject = uploadStream
    await videoEl.play()
  } catch (err) {
    uploadCameraError.value = err.message || 'No se pudo acceder a la cámara.'
    stopUploadCamera()
  }
}

const setExtraImageFile = (item, file) => {
  if (!item) return
  if (item.previewUrl) {
    URL.revokeObjectURL(item.previewUrl)
    item.previewUrl = ''
  }
  item.file = file || null
  if (file) {
    item.previewUrl = URL.createObjectURL(file)
    if (!item.name) {
      item.name = file.name.replace(/\.[^.]+$/, '')
    }
  }
}

const captureUploadFrame = async () => {
  const videoEl = getUploadVideoEl()
  if (!videoEl || !uploadCameraActive.value) {
    uploadCameraError.value = 'Activa la cámara antes de capturar.'
    return
  }
  const canvas = document.createElement('canvas')
  canvas.width = videoEl.videoWidth
  canvas.height = videoEl.videoHeight
  const ctx = canvas.getContext('2d')
  ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
  if (blob) {
    if (uploadCameraMode.value === 'extra' && uploadExtraImageId.value) {
      const item = extraImages.value.find((img) => img.id === uploadExtraImageId.value)
      const baseName = item?.name?.trim() || 'imagen-adicional'
      const file = new File([blob], `upload-${baseName}-${Date.now()}.jpg`, { type: 'image/jpeg' })
      setExtraImageFile(item, file)
      success.value = `Foto capturada para ${baseName}. Guarda para subir.`
    } else {
      const file = new File([blob], `upload-${uploadTarget.value}-${Date.now()}.jpg`, { type: 'image/jpeg' })
      files[uploadTarget.value] = file
      success.value = `Foto capturada para ${uploadTarget.value}. Guarda para subir.`
    }
  }
  stopUploadCamera()
}

const closeEditor = () => {
  editorOpen.value = false
  editorImageUrl.value = ''
  editorKey.value = ''
  editorExtraImageId.value = ''
}

const dataUrlFromFile = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })

const resizeImageFile = (file, maxDim = 640, quality = 0.5) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height))
        const size = Math.round(Math.min(img.width, img.height) * scale)
        const cx = img.width / 2
        const cy = img.height / 2
        const half = size / 2
        const sx = Math.max(0, cx - half)
        const sy = Math.max(0, cy - half)
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, sx, sy, size, size, 0, 0, size, size)
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(file)
              return
            }
            const resized = new File([blob], file.name.replace(/\.(\w+)$/, '-resized.$1'), {
              type: 'image/jpeg',
            })
            resolve(resized)
          },
          'image/jpeg',
          quality
        )
      }
      img.onerror = reject
      img.src = reader.result
    }
    reader.onerror = reject
    reader.readAsDataURL(file)
  })

const resizeFiles = async (files) => {
  const list = Array.isArray(files) ? files : [files]
  const limited = list.slice(0, 3)
  return Promise.all(limited.map((f) => resizeImageFile(f)))
}

const openEditor = async (key) => {
  try {
    const fileKey = key.replace('Url', '')
    const sourceFile = files[fileKey]
    if (!sourceFile) {
      recognitionError.value = 'Selecciona o captura la imagen antes de editar.'
      return
    }
    console.log('Abriendo editor para', key, sourceFile)
    editorImageUrl.value = await dataUrlFromFile(sourceFile)
    editorKey.value = fileKey
    editorExtraImageId.value = ''
    editorCropMode.value = 'square'
    editorMaxSize.value = 1600
    editorCropSize.value = 70
    editorCropX.value = 50
    editorCropY.value = 50
    editorQuality.value = 0.92
    editorOutputSize.value = 800
    previewWidth.value = 0
    previewHeight.value = 0
    editorOpen.value = true
  } catch (err) {
    recognitionError.value = err.message || 'No se pudo abrir el editor.'
  }
}

const openExtraEditor = async (item) => {
  try {
    if (!item?.file) {
      recognitionError.value = 'Selecciona o captura la imagen adicional antes de editar.'
      return
    }
    editorImageUrl.value = await dataUrlFromFile(item.file)
    editorKey.value = ''
    editorExtraImageId.value = item.id
    editorCropMode.value = 'square'
    editorMaxSize.value = 1600
    editorCropSize.value = 70
    editorCropX.value = 50
    editorCropY.value = 50
    editorQuality.value = 0.92
    editorOutputSize.value = 800
    previewWidth.value = 0
    previewHeight.value = 0
    editorOpen.value = true
  } catch (err) {
    recognitionError.value = err.message || 'No se pudo abrir el editor.'
  }
}

const applyCrop = async () => {
  if (!editorImageUrl.value || (!editorKey.value && !editorExtraImageId.value)) return
  updatePreviewSize()
  const img = new Image()
  img.src = editorImageUrl.value
  await new Promise((resolve, reject) => {
    img.onload = resolve
    img.onerror = reject
  })
  const prevW = previewWidth.value || img.width
  const prevH = previewHeight.value || img.height
  const scaleX = img.width / prevW
  const scaleY = img.height / prevH
  const baseDim = Math.min(prevW, prevH)
  const selSizePx = (editorCropSize.value / 100) * baseDim
  const selLeftPx = (editorCropX.value / 100) * prevW - selSizePx / 2
  const selTopPx = (editorCropY.value / 100) * prevH - selSizePx / 2
  const cropWidthImg = selSizePx * scaleX
  const cropHeightImg = selSizePx * scaleY
  let offsetX = selLeftPx * scaleX
  let offsetY = selTopPx * scaleY
  offsetX = Math.min(Math.max(offsetX, 0), Math.max(0, img.width - cropWidthImg))
  offsetY = Math.min(Math.max(offsetY, 0), Math.max(0, img.height - cropHeightImg))
  const fallbackOutput = Math.min(cropWidthImg, cropHeightImg)
  const outputSize = Math.max(300, Math.min(editorOutputSize.value || fallbackOutput, 2000))
  const canvas = document.createElement('canvas')
  canvas.width = outputSize
  canvas.height = outputSize
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, outputSize, outputSize)
  if (editorCropMode.value === 'circle') {
    ctx.save()
    ctx.beginPath()
    ctx.arc(outputSize / 2, outputSize / 2, outputSize / 2, 0, Math.PI * 2)
    ctx.clip()
    ctx.drawImage(img, offsetX, offsetY, cropWidthImg, cropHeightImg, 0, 0, outputSize, outputSize)
    ctx.restore()
  } else {
    ctx.drawImage(img, offsetX, offsetY, cropWidthImg, cropHeightImg, 0, 0, outputSize, outputSize)
  }
  const mime = 'image/jpeg'
  const quality = Math.max(0.5, Math.min(editorQuality.value || 0.82, 0.92))
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, mime, quality))
  if (blob) {
    const ext = 'jpg'
    if (editorExtraImageId.value) {
      const item = extraImages.value.find((imgItem) => imgItem.id === editorExtraImageId.value)
      const baseName = item?.name?.trim() || 'extra'
      const file = new File([blob], `${baseName}-edited.${ext}`, { type: mime })
      setExtraImageFile(item, file)
      success.value = `Imagen recortada para ${baseName}. Guarda para subir.`
    } else {
      const file = new File([blob], `${editorKey.value}-edited.${ext}`, { type: mime })
      files[editorKey.value] = file
      success.value = `Imagen recortada para ${editorKey.value}. Guarda para subir.`
    }
  }
  closeEditor()
}

watch(
  () => form.genre.trimEnd(),
  (nextGenre, prevGenre) => {
    if (loading.value || nextGenre === prevGenre) return
    if (!form.subgenre) return
    const validForGenre = items.value.some((lp) => lp.genre === nextGenre && lp.subgenre === form.subgenre.trimEnd())
    if (!validForGenre) {
      form.subgenre = ''
    }
  }
)

watch(
  () => lpId.value,
  (next, prev) => {
    if (next && next !== prev) {
      loadLp()
    }
  }
)

watch(
  () => recognitionFiles.value,
  (next) => syncRecognitionItems(next || [])
)

watch(
  () => [form.collectionId, collectionItems.value.length],
  () => syncCollectionName()
)

watch(
  () => form.currentHolderUid,
  (nextUid) => {
    const match = sharedMemberOptions.value.find((item) => item.uid === nextUid)
    form.currentHolderEmail = match?.email || ''
  }
)

const runRecognition = async () => {
  if (!recognitionFiles.value.length) {
    recognitionError.value = 'Captura una imagen de carátula o label.'
    return
  }
  recognitionLoading.value = true
  recognitionError.value = ''
  try {
    const resized = await resizeFiles(recognitionFiles.value)
    const data = await extractMetadataFromImages(resized)
    recognizedData.value = data
    const suggested = applyImageRoleSuggestions(data)
    if (suggested) {
      success.value = `Sugerencias aplicadas a ${suggested} imágenes.`
    }
    duplicateMatches.value = await lpStore.findDuplicates(data.fingerprint, lpId.value)
  } catch (err) {
    recognitionError.value = err.message || 'No se pudo extraer información de la imagen.'
  } finally {
    recognitionLoading.value = false
  }
}

const applyRecognized = () => {
  if (!recognizedData.value) return
  const incoming = recognizedData.value
  Object.assign(form, {
    album: incoming.album || form.album,
    artist: incoming.artist || form.artist,
    catalogNumber: incoming.catalogNumber || form.catalogNumber,
    country: incoming.country || form.country,
    edition: incoming.edition || form.edition,
    format: form.format || identifyFormat(incoming.format),
    rpm: incoming.rpm || form.rpm,
    vinylColor: incoming.vinylColor || form.vinylColor,
    weight: incoming.weight || form.weight,
    label: incoming.label || form.label,
    year: incoming.year || form.year,
    barcode: incoming.barcode || form.barcode,
    matrixRunout: incoming.matrixRunout || form.matrixRunout,
    informationSource: incoming.informationSource || form.informationSource || 'vision',
  })
  if (!form.locationCode && incoming.suggestedShelfCode) {
    form.locationCode = incoming.suggestedShelfCode
  }
  if (!form.notes && incoming.notes) {
    form.notes = incoming.notes
  }
  if (Array.isArray(incoming.tracks) && incoming.tracks.length) {
    form.tracks = ensureTrackIds(incoming.tracks)
  }
  success.value = 'Datos de la imagen aplicados. Revisa y guarda para persistir.'
}

const buildPayload = () => normalizeLp({
  ...form,
  tracks: sanitizeTracks(form.tracks),
  extraImages: extraImages.value.map((image) => ({
    id: image.id,
    name: (image.name || '').trim(),
    url: image.url || '',
  })),
})

const handleSave = async () => {
  saving.value = true
  error.value = ''
  success.value = ''
  try {
    const payload = buildPayload()
    const imageFiles = {
      ...files,
      extraImages: extraImages.value.filter((image) => image.file).map((image) => ({
        id: image.id,
        name: (image.name || '').trim(),
        file: image.file,
      })),
    }
    const hasFiles = Object.values(imageFiles).some(value => Array.isArray(value) ? value.length : !!value)
    if (!isNew.value && !hasFiles && JSON.stringify(payload) === savedPayload) {
      success.value = 'No hay cambios para guardar.'
      return
    }
    if (isNew.value) {
      const created = await lpStore.createWithImages(payload, imageFiles)
      success.value = 'LP creado correctamente.'
      router.replace({ name: 'lp-edit', params: { id: created.id } })
    } else {
      await lpStore.updateWithImages(lpId.value, payload, imageFiles)
      await loadLp()
      success.value = 'Datos guardados correctamente.'
    }
    Object.keys(files).forEach((k) => {
      files[k] = k === 'extraImages' ? [] : null
    })
    extraImages.value.forEach((image) => {
      image.file = null
      if (image.previewUrl) {
        URL.revokeObjectURL(image.previewUrl)
        image.previewUrl = ''
      }
    })
  } catch (err) {
    error.value = err.message || 'No se pudo guardar.'
  } finally {
    saving.value = false
  }
}

const openDeleteDialog = () => {
  deleteOpen.value = true
  deleteConfirm.value = ''
  deleteError.value = ''
}

const closeDeleteDialog = () => {
  deleteOpen.value = false
  deleteConfirm.value = ''
  deleteError.value = ''
}

const confirmDelete = async () => {
  if (deleteConfirm.value.trim() !== 'ELIMINAR') {
    deleteError.value = 'Debes escribir ELIMINAR en mayúsculas para confirmar.'
    return
  }
  if (!lpId.value) {
    deleteError.value = 'No se encontró el LP para eliminar.'
    return
  }
  deleting.value = true
  deleteError.value = ''
  try {
    const imageUrls = [
      ...Object.values(existingImages).filter(Boolean),
      ...extraImages.value.map((image) => image.url).filter(Boolean),
      legacyInnerSleeveUrl.value,
    ]
    await lpStore.removeWithAssets(lpId.value, imageUrls)
    closeDeleteDialog()
    router.push({ name: 'lps' })
  } catch (err) {
    deleteError.value = err.message || 'No se pudo eliminar el LP.'
  } finally {
    deleting.value = false
  }
}

const openImagePreview = (url, label) => {
  if (!url) return
  imagePreviewSrc.value = url
  imagePreviewLabel.value = label || 'Imagen del LP'
}

const closeImagePreview = () => {
  imagePreviewSrc.value = ''
  imagePreviewLabel.value = ''
}

const syncCollectionName = () => {
  if (!form.collectionId) {
    form.collectionName = ''
    form.collectionDiscNumber = ''
    form.collectionSideInfo = ''
    return
  }
  const match = collectionItems.value.find((c) => c.id === form.collectionId)
  if (match) {
    form.collectionName = match.name
  }
}

const openCollectionModal = () => {
  collectionDraft.name = ''
  collectionDraft.expectedCount = ''
  collectionDraft.notes = ''
  collectionError.value = ''
  collectionModalOpen.value = true
}

const closeCollectionModal = () => {
  collectionModalOpen.value = false
  collectionError.value = ''
}

const createCollection = async () => {
  collectionError.value = ''
  try {
    const created = await collectionStore.create({
      name: collectionDraft.name,
      expectedCount: collectionDraft.expectedCount,
      notes: collectionDraft.notes,
    })
    form.collectionId = created.id
    form.collectionName = created.name
    closeCollectionModal()
  } catch (err) {
    collectionError.value = err.message || 'No se pudo crear la colección.'
  }
}

const openShareModal = () => {
  shareEmail.value = ''
  shareError.value = ''
  shareModalOpen.value = true
}

const closeShareModal = () => {
  shareModalOpen.value = false
  shareError.value = ''
  shareEmail.value = ''
}

const sendShareInvite = async () => {
  if (!lpId.value) {
    shareError.value = 'Guarda el LP antes de compartirlo.'
    return
  }
  shareError.value = ''
  shareSending.value = true
  try {
    await shareStore.sendInvite({ lpId: lpId.value, email: shareEmail.value })
    success.value = `Invitación enviada a ${shareEmail.value}.`
    closeShareModal()
  } catch (err) {
    shareError.value = err.message || 'No se pudo enviar la invitación.'
  } finally {
    shareSending.value = false
  }
}

const goBack = () => {
  router.push({ name: 'lps' })
}

const goToLp = (id) => {
  router.push({ name: 'lp-edit', params: { id } })
}

const removeExistingImage = async (key) => {
  if (!lpId.value) {
    error.value = 'Guarda el LP antes de eliminar imágenes.'
    return
  }
  const url = existingImages[key]
  if (!url) return
  const label = imageLabels[key] || 'imagen'
  const confirmed = window.confirm(`¿Eliminar ${label} del registro y Storage?`)
  if (!confirmed) return
  removingImageKey.value = key
  error.value = ''
  success.value = ''
  try {
    await lpStore.removeImage(lpId.value, key, url)
    existingImages[key] = ''
    success.value = `${label} eliminada correctamente.`
  } catch (err) {
    error.value = err.message || 'No se pudo eliminar la imagen.'
  } finally {
    removingImageKey.value = ''
  }
}

const addExtraImage = () => {
  extraImages.value = [
    ...extraImages.value,
    {
      id: buildExtraImageId(),
      name: '',
      url: '',
      file: null,
      previewUrl: '',
    },
  ]
}

const onExtraImageFileChange = (event, item) => {
  const file = event.target.files?.[0] || null
  setExtraImageFile(item, file)
}

const removeExtraImage = async (item) => {
  if (!item) return
  if (!item.url) {
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
    extraImages.value = extraImages.value.filter((img) => img.id !== item.id)
    return
  }
  if (!lpId.value) {
    error.value = 'Guarda el LP antes de eliminar imágenes guardadas.'
    return
  }
  const label = item.name || 'imagen adicional'
  const confirmed = window.confirm(`¿Eliminar "${label}" del registro y Storage?`)
  if (!confirmed) return
  removingImageKey.value = item.id
  error.value = ''
  success.value = ''
  try {
    await lpStore.removeExtraImage(lpId.value, item.id, item.url)
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
    extraImages.value = extraImages.value.filter((img) => img.id !== item.id)
    success.value = `Imagen "${label}" eliminada correctamente.`
  } catch (err) {
    error.value = err.message || 'No se pudo eliminar la imagen adicional.'
  } finally {
    removingImageKey.value = ''
  }
}

const generateLocationCode = () => {
  const g = normalizeLocationPart(form.genre || form.format, 'GEN')
  const sg = normalizeLocationPart(form.subgenre || form.edition, 'SUB')
  const num = sequenceNumber.value
  form.locationCode = `${g}-${sg}-${num}`
}

const makeTrackId = () => `trk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

const ensureTrackIds = (tracks = []) =>
  tracks.map((track) => {
    if (!track || typeof track !== 'object') return { _localId: makeTrackId(), title: '' }
    return track._localId ? track : { ...track, _localId: makeTrackId() }
  })

const sanitizeTracks = (tracks = []) =>
  tracks.map((track) => {
    if (!track || typeof track !== 'object') return track
    const { _localId, ...rest } = track
    return rest
  })

const addTrack = () => {
  form.tracks = [
    ...form.tracks,
    {
      _localId: makeTrackId(),
      side: 'A',
      number: form.tracks.length + 1,
      title: '',
      duration: '',
      composer: '',
      trackNotes: '',
    },
  ]
}

const removeTrack = (index) => {
  if (!Array.isArray(form.tracks)) return
  const copy = [...form.tracks]
  copy.splice(index, 1)
  form.tracks = copy
}

const dragIndex = ref(null)
const dragOverIndex = ref(null)

const reorderTracks = (from, to) => {
  if (!Array.isArray(form.tracks)) return
  if (from === to || from < 0 || to < 0) return
  const copy = [...form.tracks]
  const [moved] = copy.splice(from, 1)
  copy.splice(to, 0, moved)
  form.tracks = copy
}

const onDragStart = (index, event) => {
  dragIndex.value = index
  if (event?.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(index))
  }
}

const onDragOver = (index, event) => {
  event?.preventDefault()
  dragOverIndex.value = index
  if (event?.dataTransfer) {
    event.dataTransfer.dropEffect = 'move'
  }
}

const onDrop = (index) => {
  if (dragIndex.value === null || dragIndex.value === undefined) {
    dragOverIndex.value = null
    return
  }
  reorderTracks(dragIndex.value, index)
  dragIndex.value = null
  dragOverIndex.value = null
}

const onDragEnd = () => {
  dragIndex.value = null
  dragOverIndex.value = null
}

const moveTrack = (index, delta) => {
  if (!Array.isArray(form.tracks)) return
  const target = index + delta
  if (target < 0 || target >= form.tracks.length) return
  const copy = [...form.tracks]
  const temp = copy[index]
  copy[index] = copy[target]
  copy[target] = temp
  form.tracks = copy
}

const sideRank = (side) => {
  const value = (side || '').toString().trim().toUpperCase()
  if (!value) return 99
  if (value.startsWith('A')) return 0
  if (value.startsWith('B')) return 1
  const numeric = Number(value)
  if (!Number.isNaN(numeric)) return 2 + numeric
  return 99
}

const trackNumber = (track) => {
  const numeric = Number(track?.number)
  return Number.isNaN(numeric) ? 9999 : numeric
}

const sortTracksBySideNumber = () => {
  if (!Array.isArray(form.tracks)) return
  const copy = [...form.tracks]
  copy.sort((a, b) => {
    const sideDiff = sideRank(a?.side) - sideRank(b?.side)
    if (sideDiff !== 0) return sideDiff
    const numDiff = trackNumber(a) - trackNumber(b)
    if (numDiff !== 0) return numDiff
    return (a?.title || '').localeCompare(b?.title || '')
  })
  form.tracks = copy
}

const stopBarcodeScan = () => {
  scanningBarcode.value = false
  if (scanInterval) clearInterval(scanInterval)
  scanInterval = null
  if (barcodeVideo.value) {
    barcodeVideo.value.pause()
    barcodeVideo.value.srcObject = null
  }
  if (barcodeStream) {
    barcodeStream.getTracks().forEach((t) => t.stop())
    barcodeStream = null
  }
}

const startBarcodeScan = async () => {
  scanError.value = ''
  scanningBarcode.value = false
  stopBarcodeScan()
  if (!('BarcodeDetector' in window)) {
    scanError.value = 'BarcodeDetector no soportado en este navegador.'
    return
  }
  try {
    const detector = new window.BarcodeDetector({
      formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39'],
    })
    scanningBarcode.value = true
    await nextTick()
    barcodeStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
      audio: false,
    })
    if (!barcodeVideo.value) {
      throw new Error('No se pudo iniciar video.')
    }
    barcodeVideo.value.srcObject = barcodeStream
    await barcodeVideo.value.play()
    scanInterval = setInterval(async () => {
      if (!scanningBarcode.value || !barcodeVideo.value) return
      try {
        const barcodes = await detector.detect(barcodeVideo.value)
        if (barcodes.length) {
          const code = barcodes[0].rawValue || barcodes[0].rawData || ''
          if (code) {
            form.barcode = code
            success.value = `Código detectado: ${code}`
            stopBarcodeScan()
          }
        }
      } catch (err) {
        scanError.value = err.message || 'Fallo detectando código.'
        stopBarcodeScan()
      }
    }, 400)
  } catch (err) {
    scanError.value = err.message || 'No se pudo acceder a la cámara.'
    stopBarcodeScan()
  }
}

const printLabel = () => {
  const code = form.locationCode || 'SIN-CODIGO'
  const artist = form.artist || 'Artista'
  const album = form.album || 'Álbum'
  const html = `
    <html>
      <head>
        <title>Etiqueta LP</title>
        <style>
          body { margin: 0; font-family: Arial, sans-serif; }
          .label {
            width: 260px;
            padding: 12px;
            border: 1px solid #000;
            font-size: 14px;
          }
          .code {
            font-size: 18px;
            font-weight: bold;
            margin-bottom: 6px;
          }
          .text { line-height: 1.35; }
        </style>
      </head>
      <body>
        <div class="label">
          <div class="code">${code}</div>
          <div class="text">${artist}</div>
          <div class="text">${album}</div>
        </div>
      </body>
    </html>
  `
  const w = window.open('', 'label', 'width=320,height=220')
  w.document.open()
  w.document.write(html)
  w.document.close()
  w.onload = () => w.print()
}
</script>

<template>
  <main class="page">
    <header class="page__header">
      <div>
        <h1>{{ isNew ? 'Registrar LP con IA y fotos' : `Información de ${form.album || 'LP'}` }}</h1>
        <p class="muted">Catalogación asistida por IA, OCR de carátula/label y marcado físico.</p>
        <PlayCount v-if="!isNew" class="muted small" :lp-id="lpId" />
      </div>
      <div class="actions">
        <button class="ghost" type="button" @click="goBack">Volver</button>
        <button
          v-if="!isNew"
          class="ghost recognition-toggle"
          type="button"
          :disabled="loading || saving || deleting"
          :aria-expanded="sectionsOpen.recognition"
          aria-controls="lp-recognition"
          @click="toggleSection('recognition')"
        >
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
            <path d="M10 4 12.5 11 19 13.5 12.5 16 10 23 7.5 16 1 13.5 7.5 11Z M19 1 20 4 23 5 20 6 19 9 18 6 15 5 18 4Z"/>
          </svg>
          {{ sectionsOpen.recognition ? 'Ocultar IA' : 'Reconocer con IA' }}
        </button>
        <button v-if="!isNew && isOwner" class="ghost" type="button" :disabled="saving || loading" @click="openShareModal">
          Compartir LP
        </button>
        <button
          v-if="!isNew && isOwner"
          class="ghost danger"
          type="button"
          :disabled="deleting || saving || loading"
          @click="openDeleteDialog"
        >
          {{ deleting ? 'Eliminando...' : 'Eliminar' }}
        </button>
        <button type="button" :disabled="saving || loading || deleting" @click="handleSave">
          {{ saving ? 'Guardando...' : isNew ? 'Crear LP' : 'Guardar cambios' }}
        </button>
      </div>
    </header>

    <section v-if="loading" class="empty">Cargando datos del LP...</section>
    <section v-else class="layout">
      <div v-show="sectionsOpen.recognition" id="lp-recognition" class="card accent">
        <div class="recognition-header">
          <div>
            <h2>Reconocimiento asistido</h2>
            <p class="muted small">
              Sube una foto de la carátula o del label. El modelo extrae metadatos y sugiere un código físico.
            </p>
          </div>
          <div class="recognition-controls">
            <button type="button" class="ghost" :disabled="recognitionCameraActive" @click="startRecognitionCamera">
              {{ recognitionCameraActive ? 'Cámara activa' : 'Usar cámara' }}
            </button>
            <button type="button" :disabled="recognitionLoading || !recognitionFiles.length" @click="runRecognition">
              {{ recognitionLoading ? 'Leyendo imagen...' : 'Leer con IA' }}
            </button>
          </div>
          <p class="muted small">
            Puedes seleccionar varias imágenes (carátula, lado A/B, interna) antes de leer con IA. Capturas con cámara se añaden a la lista.
          </p>
          <p v-if="recognitionCameraError" class="alert error inline">{{ recognitionCameraError }}</p>
          <div v-if="recognitionCameraActive" class="cam-preview">
            <video ref="recognitionVideo" class="cam-video" autoplay muted playsinline />
            <div class="cam-actions">
              <button type="button" class="ghost" @click="captureRecognitionFrame">Capturar</button>
              <button type="button" class="ghost danger" @click="stopRecognitionCamera">Cerrar cámara</button>
            </div>
          </div>
        </div>
        <p v-if="recognitionError" class="alert error inline">{{ recognitionError }}</p>
        <div v-if="recognitionItems.length" class="selected-files">
          <div class="selected-header">
            <p class="eyebrow">Imágenes listas ({{ recognitionItems.length }})</p>
            <button type="button" class="ghost" @click="assignAllRecognition">Asignar seleccionadas</button>
          </div>
          <div class="recognition-grid">
            <div class="recognition-item" v-for="item in recognitionItems" :key="item.id">
              <img :src="item.previewUrl" :alt="item.file.name" class="recognition-thumb" />
              <div class="recognition-meta">
                <p class="name">{{ item.file.name }}</p>
                <label class="mini">
                  <span>Asignar a</span>
                  <select v-model="item.target">
                    <option value="">Selecciona</option>
                    <option v-for="target in recognitionTargets" :key="target.value" :value="target.value">
                      {{ target.label }}
                    </option>
                  </select>
                </label>
                <div class="recognition-actions">
                  <button type="button" class="ghost" @click="assignRecognitionPhoto(item)" :disabled="!item.target">
                    Asignar
                  </button>
                </div>
              </div>
            </div>
          </div>
          <p class="muted small">Estas imágenes se copiarán a Fotografías. Guarda para subirlas a Storage.</p>
        </div>

        <div v-if="recognizedData" class="recognized">
          <div class="recognized__summary">
            <p class="eyebrow">Resultado del modelo</p>
            <h3>{{ recognizedData.artist || 'Artista' }} — {{ recognizedData.album || 'Álbum' }}</h3>
            <p class="muted small">
              Sello {{ recognizedData.label || '—' }} · Cat {{ recognizedData.catalogNumber || '—' }} · Año
              {{ recognizedData.year || '—' }}
            </p>
            <p v-if="recognizedData.suggestedShelfCode" class="tag tag--location">
              Código físico sugerido: {{ recognizedData.suggestedShelfCode }}
            </p>
          </div>
          <div class="recognized__actions">
            <button type="button" class="ghost" @click="applyRecognized">Aplicar al formulario</button>
          </div>
          <div v-if="recognizedData.tracks?.length" class="recognized__tracks">
            <p class="eyebrow">Tracks detectados ({{ recognizedData.tracks.length }})</p>
            <ul>
              <li v-for="track in recognizedData.tracks" :key="`${track.side}-${track.number}-${track.title}`">
                <span class="track-meta">
                  <strong>{{ track.side || '—' }}</strong>
                  <span class="dot" />
                  <span>#{{ track.number }}</span>
                </span>
                <div class="track-title">
                  <span>{{ track.title || 'Título desconocido' }}</span>
                  <span class="composer">{{ track.duration }}</span>
                </div>
                <span class="composer">{{ track.composer }}</span>
              </li>
            </ul>
          </div>
        </div>

        <div v-if="duplicateMatches.length" class="duplicates">
          <p class="eyebrow">Posibles duplicados</p>
          <p class="muted small">Si ya existe, ábrelo para evitar capturar dos veces.</p>
          <div class="duplicate-list">
            <button
              v-for="dup in duplicateMatches"
              :key="dup.id"
              type="button"
              class="ghost"
              @click="goToLp(dup.id)"
            >
              {{ dup.artist || 'Artista' }} — {{ dup.album || 'Álbum' }} ({{ dup.catalogNumber || 'Sin catálogo' }})
            </button>
          </div>
        </div>
      </div>
      <div v-if="editorOpen" class="modal-backdrop">
        <div class="modal">
            <div class="modal__header">
              <h3>Editar imagen ({{ editorKey }})</h3>
              <button class="ghost danger" type="button" @click="closeEditor">Cerrar</button>
            </div>
            <div v-if="editorImageUrl" class="modal__body">
              <div class="edit-container">
              <img
                ref="previewImg"
                :src="editorImageUrl"
                alt="Imagen a editar"
                class="edit-preview"
                @load="updatePreviewSize"
              />
              <div class="selection-overlay" :style="selectionStyle"></div>
            </div>
            <div class="modal__controls">
              <label>
                <span>Modo de recorte</span>
                <select v-model="editorCropMode">
                  <option value="square">Cuadrado</option>
                  <option value="circle">Circular</option>
                </select>
              </label>
              <label class="desktop-only">
                <span>Tamaño máximo (px)</span>
                <input type="number" v-model.number="editorMaxSize" min="400" max="4000" step="50" />
              </label>
              <label class="desktop-only">
                <span>Calidad JPEG (0.5 - 0.92)</span>
                <input type="number" v-model.number="editorQuality" min="0.5" max="0.92" step="0.01" />
              </label>
              <label class="desktop-only">
                <span>Resolución de salida (px)</span>
                <input type="number" v-model.number="editorOutputSize" min="300" max="2000" step="50" />
              </label>
              <label>
                <span>Tamaño selección (%)</span>
                <input type="range" v-model.number="editorCropSize" min="20" max="100" />
              </label>
              <label>
                <span>Posición X (%)</span>
                <input type="range" v-model.number="editorCropX" min="0" max="100" />
              </label>
              <label>
                <span>Posición Y (%)</span>
                <input type="range" v-model.number="editorCropY" min="0" max="100" />
              </label>
              <button type="button" @click="applyCrop">Aplicar y reemplazar</button>
            </div>
          </div>
        </div>
      </div>

      <div v-if="shareModalOpen" class="modal-backdrop" @click.self="closeShareModal">
        <div class="modal">
          <div class="modal__header">
            <h3>Compartir LP</h3>
            <button class="ghost danger" type="button" @click="closeShareModal">Cerrar</button>
          </div>
          <div class="modal__body">
            <label>
              <span>Email del usuario</span>
              <input v-model="shareEmail" type="email" placeholder="persona@correo.com" />
            </label>
            <p class="muted small">
              Se enviará una invitación. Cuando la otra persona la acepte, verá este mismo LP en su sesión.
            </p>
            <p v-if="shareError" class="alert error inline">{{ shareError }}</p>
            <div class="actions">
              <button type="button" class="ghost" @click="closeShareModal">Cancelar</button>
              <button type="button" :disabled="shareSending" @click="sendShareInvite">
                {{ shareSending ? 'Enviando...' : 'Enviar invitación' }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div v-if="collectionModalOpen" class="modal-backdrop" @click.self="closeCollectionModal">
        <div class="modal">
          <div class="modal__header">
            <h3>Nueva colección</h3>
            <button class="ghost danger" type="button" @click="closeCollectionModal">Cerrar</button>
          </div>
          <div class="modal__body">
            <label>
              <span>Nombre</span>
              <input v-model="collectionDraft.name" type="text" placeholder="Ej: Grandes Compositores" />
            </label>
            <label>
              <span>Cantidad total estimada</span>
              <input v-model="collectionDraft.expectedCount" type="number" min="0" placeholder="Ej: 100" />
            </label>
            <label>
              <span>Notas</span>
              <textarea v-model="collectionDraft.notes" rows="2" placeholder="Notas opcionales" />
            </label>
            <p v-if="collectionError" class="alert error inline">{{ collectionError }}</p>
            <div class="actions">
              <button type="button" class="ghost" @click="closeCollectionModal">Cancelar</button>
              <button type="button" @click="createCollection">Crear colección</button>
            </div>
          </div>
        </div>
      </div>

      <div v-if="deleteOpen" class="modal-backdrop" @click.self="closeDeleteDialog">
        <div class="modal">
          <div class="modal__header">
            <h3>Eliminar LP</h3>
            <button class="ghost danger" type="button" @click="closeDeleteDialog">Cerrar</button>
          </div>
          <div class="modal__body">
            <p class="muted">
              Esta acción eliminará el registro, las imágenes en Storage y el índice de búsqueda semántica.
              Para confirmar, escribe <strong>ELIMINAR</strong> en el campo.
            </p>
            <label>
              <span>Confirmación</span>
              <input v-model="deleteConfirm" type="text" placeholder="ELIMINAR" />
            </label>
            <p v-if="deleteError" class="alert error inline">{{ deleteError }}</p>
            <div class="actions">
              <button type="button" class="ghost" @click="closeDeleteDialog">Cancelar</button>
              <button type="button" class="ghost danger" :disabled="deleting" @click="confirmDelete">
                {{ deleting ? 'Eliminando...' : 'Eliminar definitivamente' }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div v-if="imagePreviewSrc" class="modal-backdrop" @click.self="closeImagePreview">
        <div class="modal modal--image">
          <div class="modal__header">
            <h3>{{ imagePreviewLabel }}</h3>
            <button class="ghost danger" type="button" @click="closeImagePreview">Cerrar</button>
          </div>
          <div class="modal__body">
            <img :src="imagePreviewSrc" :alt="imagePreviewLabel" class="modal-image" />
          </div>
        </div>
      </div>

      <div class="card card--collapsible">
        <header class="card__toggle" @click="toggleSection('general')">
          <h2>Datos generales</h2>
          <span>{{ sectionsOpen.general ? '▲' : '▼' }}</span>
        </header>
        <div v-if="sectionsOpen.general" class="grid">
          <label class="short">
            <span>Número</span>
            <input v-model="form.number" type="text" placeholder="Ej: 001" />
          </label>
          <label>
            <span>Número de catálogo</span>
            <input v-model="form.catalogNumber" type="text" placeholder="ADS-2" />
          </label>
          <label class="album">
            <span>Álbum</span>
            <input v-model="form.album" type="text" placeholder="Ej: 50 Great Music Treasures" />
          </label>
          <CatalogField class="artist" v-model="form.artist" field="artist" label="Artista"
            placeholder="Ej: Various Artists" :options="suggestions.artist" />
          <CatalogField class="wide" v-model="form.label" field="label" label="Label"
            placeholder="All Disc" :options="suggestions.label" />
          <CatalogField v-model="form.country" field="country" label="País"
            placeholder="Estados Unidos" :options="suggestions.country" />
          <label class="short">
            <span>Año</span>
            <input v-model="form.year" type="text" placeholder="1964" />
          </label>
          <label>
            <span>Formato</span>
            <select v-model="form.format">
              <option value="" disabled>Selecciona</option>
              <option v-if="form.format && !formats.includes(form.format)" :value="form.format" disabled>
                {{ form.format }} (formato anterior)
              </option>
              <option v-for="format in formats" :key="format" :value="format">{{ format }}</option>
            </select>
          </label>
          <label>
            <span>Velocidad (RPM)</span>
            <input v-model="form.rpm" type="text" placeholder="33" />
          </label>
          <label>
            <span>Edición</span>
            <input v-model="form.edition" type="text" placeholder="Stereo 33..." />
          </label>
          <label>
            <span>Peso</span>
            <input v-model="form.weight" type="text" placeholder="Standard" />
          </label>
          <CatalogField v-model="form.vinylColor" field="vinylColor" label="Color vinilo"
            placeholder="Negro" :options="suggestions.vinylColor" />
          <label class="paired">
            <span>Género</span>
            <div class="inline-field">
              <select v-model="form.genre">
                <option value="">—</option>
                <option v-for="g in genreOptions" :key="g" :value="g">{{ g }}</option>
              </select>
              <input v-model="form.genre" @blur="form.genre = form.genre.trimEnd()" type="text" placeholder="Nuevo género" />
            </div>
          </label>
          <label class="paired">
            <span>Subgénero</span>
            <div class="inline-field">
              <select v-model="form.subgenre">
                <option value="">—</option>
                <option v-for="sg in subgenreOptions" :key="sg" :value="sg">{{ sg }}</option>
              </select>
              <input v-model="form.subgenre" @blur="form.subgenre = form.subgenre.trimEnd()" type="text" placeholder="Nuevo subgénero" />
            </div>
          </label>
          <CatalogField v-model="form.coverState" field="coverState" label="Estado tapa"
            placeholder="Bueno" :options="suggestions.coverState" />
          <label>
            <span>Estado disco</span>
            <input v-model="form.recordState" type="text" placeholder="VG+" />
          </label>
          <label>
            <span>ID original</span>
            <input v-model="form.originalId" type="text" placeholder="LP032" />
          </label>
          <label>
            <span>Fuente de información</span>
            <input v-model="form.informationSource" type="text" placeholder="label_..." />
          </label>
          <label class="paired">
            <span>Código físico / ubicación</span>
            <div class="inline-field">
              <input v-model="form.locationCode" type="text" placeholder="Ej: BAR-001 o Estante A1-03" />
              <button class="ghost" type="button" @click="generateLocationCode">Generar</button>
              <button type="button" @click="printLabel" :disabled="!form.locationCode">Imprimir etiqueta</button>
            </div>
            <p class="muted small">Siguiente número sugerido: {{ sequenceNumber }}</p>
          </label>
          <div class="paired">
            <label for="location-color">Color de ubicación</label>
            <div class="inline-field">
              <input id="location-color" type="color" :value="form.locationColor || '#000000'"
                style="width: 4rem; height: 2.5rem; padding: 3px"
                @input="form.locationColor = $event.target.value" />
              <span>{{ form.locationColor || 'Sin color' }}</span>
              <button v-if="form.locationColor" type="button" class="ghost" @click="form.locationColor = ''">Quitar</button>
              <button v-else type="button" class="ghost" @click="form.locationColor = '#000000'">Usar negro</button>
            </div>
            <div v-if="locationColors.length" class="location-palette" role="group" aria-label="Colores de ubicación más usados">
              <span class="muted small">Más usados</span>
              <button v-for="{ value, count } in locationColors" :key="value" type="button"
                :style="{ backgroundColor: value }" class="location-swatch"
                :aria-pressed="form.locationColor?.toUpperCase() === value"
                :aria-label="`${value}, ${count} ${count === 1 ? 'disco' : 'discos'}`"
                :title="`${value} · ${count} ${count === 1 ? 'disco' : 'discos'}`"
                @click="form.locationColor = value"></button>
              <button v-if="suggestions.locationColor.length > 8" type="button" class="ghost"
                :aria-expanded="showAllColors" @click="showAllColors = !showAllColors">
                {{ showAllColors ? 'Ver menos' : 'Ver todos' }}
              </button>
            </div>
          </div>
          <label class="paired">
            <span>Código de barras / UPC</span>
            <div class="inline-field">
              <input v-model="form.barcode" type="text" placeholder="UPC o EAN" />
              <button type="button" class="ghost" @click="startBarcodeScan" :disabled="scanningBarcode">
                {{ scanningBarcode ? 'Escaneando...' : 'Escanear con cámara' }}
              </button>
              <button type="button" class="ghost" v-if="scanningBarcode" @click="stopBarcodeScan">Detener</button>
            </div>
            <p v-if="scanError" class="muted small error-text">{{ scanError }}</p>
            <div v-if="scanningBarcode" class="scan-container">
              <video ref="barcodeVideo" class="scan-video" autoplay muted playsinline />
              <p class="muted small">Apunta el código para capturarlo.</p>
            </div>
          </label>
          <label class="paired">
            <span>Matrix / Runout</span>
            <input v-model="form.matrixRunout" type="text" placeholder="Grabado en el surco" />
          </label>
          <label class="paired">
            <span>Colección</span>
            <div class="inline-field">
              <select v-model="form.collectionId">
                <option value="">Sin colección</option>
                <option v-for="c in collectionItems" :key="c.id" :value="c.id">{{ c.name }}</option>
              </select>
              <button type="button" class="ghost" @click="openCollectionModal">Crear colección</button>
            </div>
            <p v-if="collectionsLoading" class="muted small">Cargando colecciones...</p>
          </label>
          <label v-if="form.collectionId">
            <span># Disco / Volumen</span>
            <input v-model="form.collectionDiscNumber" type="text" placeholder="Ej: 2 o Vol. 3" />
          </label>
          <label v-if="form.collectionId">
            <span>Referencia de lados</span>
            <input v-model="form.collectionSideInfo" type="text" placeholder="Ej: Lado 3-4 o A/B" />
          </label>
          <label class="paired" :class="{ full: form.collectionId }">
            <span>Notas</span>
            <textarea v-model="form.notes" rows="2" placeholder="Notas adicionales" />
          </label>
          <label v-if="!isNew" class="paired">
            <span>Compartido con</span>
            <div class="tag-list" v-if="sharedMemberOptions.length > 1">
              <span v-for="member in sharedMemberOptions.slice(1)" :key="member.uid" class="tag">
                {{ member.email }}
              </span>
            </div>
            <p v-else class="muted small">Este LP aún no está compartido.</p>
          </label>
          <label v-if="!isNew" class="paired">
            <span>Quién lo tiene actualmente</span>
            <select v-model="form.currentHolderUid">
              <option v-for="member in sharedMemberOptions" :key="member.uid" :value="member.uid">
                {{ member.email }}
              </option>
            </select>
          </label>
        </div>
      </div>

      <div class="card card--collapsible">
        <header class="card__toggle" @click="toggleSection('tracks')">
          <h2>Tracklist ({{ form.tracks?.length || 0 }})</h2>
          <span>{{ sectionsOpen.tracks ? '▲' : '▼' }}</span>
        </header>
        <div v-if="sectionsOpen.tracks">
          <div class="tracks-header">
            <div>
              <p class="muted small">Se guardarán como array de tracks en Firestore junto al LP.</p>
            </div>
            <div class="tracks-actions">
              <button class="ghost" type="button" @click="addTrack">Agregar track</button>
              <button class="ghost" type="button" @click="sortTracksBySideNumber" :disabled="!form.tracks?.length">
                Ordenar por lado/#
              </button>
              <button class="ghost" type="button" @click="form.tracks = []" :disabled="!form.tracks?.length">
                Vaciar tracks
              </button>
            </div>
          </div>
          <div v-if="!form.tracks || !form.tracks.length" class="empty small">
            Sin tracks. Usa "Agregar track" para capturar la lista.
          </div>
          <ol v-else class="tracklist editable">
            <li
              v-for="(track, idx) in form.tracks"
              :key="track._localId || idx"
              :class="{ 'drag-over': idx === dragOverIndex }"
              @dragover="onDragOver(idx, $event)"
              @drop="onDrop(idx)"
            >
              <div class="track-row">
                <label class="mini">
                  <span>Lado</span>
                  <input v-model="track.side" type="text" placeholder="A/B/1/2" />
                </label>
                <label class="mini">
                  <span>#</span>
                  <input v-model="track.number" type="number" min="1" placeholder="1" />
                </label>
                <label class="wide">
                  <span>Título</span>
                  <input v-model="track.title" type="text" placeholder="Título de la canción" />
                </label>
                <label class="mini">
                  <span>Duración</span>
                  <input v-model="track.duration" type="text" placeholder="03:25" />
                </label>
                <label class="wide">
                  <span>Compositor</span>
                  <input v-model="track.composer" type="text" placeholder="Autor / Compositor" />
                </label>
                <label class="wide">
                  <span>Notas</span>
                  <input v-model="track.trackNotes" type="text" placeholder="Notas del track" />
                </label>
                <div class="track-actions">
                  <button
                    type="button"
                    class="ghost drag-handle"
                    title="Arrastrar"
                    draggable="true"
                    @dragstart="onDragStart(idx, $event)"
                    @dragend="onDragEnd"
                  >
                    Mover
                  </button>
                  <button
                    type="button"
                    class="ghost"
                    :disabled="idx === 0"
                    title="Subir"
                    @click="moveTrack(idx, -1)"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    class="ghost"
                    :disabled="idx === form.tracks.length - 1"
                    title="Bajar"
                    @click="moveTrack(idx, 1)"
                  >
                    ↓
                  </button>
                  <button type="button" class="ghost danger" @click="removeTrack(idx)">Eliminar</button>
                </div>
              </div>
            </li>
          </ol>
        </div>
      </div>

      <div class="card card--collapsible">
        <header class="card__toggle" @click="toggleSection('photos')">
          <h2>Fotografías</h2>
          <span>{{ sectionsOpen.photos ? '▲' : '▼' }}</span>
        </header>
        <div v-if="sectionsOpen.photos">
          <p class="muted small">
            Usa la cámara o galería. Selecciona el tipo de foto y súbela; al guardar se envía a Storage y se actualiza en Firestore.
          </p>
          <div class="upload-single">
            <label class="mini">
              <span>Tipo</span>
              <select v-model="uploadTarget">
                <option value="coverFront">Carátula frontal</option>
                <option value="coverBack">Carátula trasera</option>
                <option value="sideA">Lado A (label)</option>
                <option value="sideB">Lado B (label)</option>
              </select>
            </label>
            <div class="full capture-block">
              <span>Archivo / Cámara</span>
              <div class="upload-actions">
                <label class="ghost file-upload">
                  <span>Elegir archivo</span>
                  <input type="file" accept="image/*" @change="onFileChange($event, uploadTarget)" />
                </label>
                <button type="button" class="ghost" @click="startUploadCamera">Usar cámara</button>
              </div>
              <p v-if="files[uploadTarget]" class="muted small">
                Seleccionado: {{ files[uploadTarget].name }}
              </p>
              <div v-if="uploadCameraActive && uploadCameraMode === 'standard'" class="cam-preview">
                <video ref="uploadVideo" class="cam-video" autoplay muted playsinline />
                <div class="cam-actions">
                  <button type="button" class="ghost" @click="captureUploadFrame">Capturar</button>
                  <button type="button" class="ghost danger" @click="stopUploadCamera">Cerrar cámara</button>
                </div>
              </div>
            </div>
          </div>
          <div class="upload-grid">
            <div class="upload" v-for="(url, key) in existingImages" :key="key">
            <div class="label-row">
                <span>{{ imageLabels[key] }}</span>
              </div>
              <div v-if="url" class="thumb-wrapper">
                <button type="button" class="thumb-button" @click="openImagePreview(url, imageLabels[key])">
                  <img :src="url" class="thumb" alt="Imagen existente" />
                </button>
                <button
                  type="button"
                  class="thumb-remove"
                  :disabled="removingImageKey === key"
                  @click="removeExistingImage(key)"
                  :aria-label="`Eliminar ${imageLabels[key]}`"
                >
                  ×
                </button>
              </div>
              <p v-if="files[key.replace('Url','')]" class="muted small">Nueva imagen lista para guardar.</p>
              <p v-else-if="!url" class="muted small">No hay imagen seleccionada.</p>
              <div class="edit-actions" v-if="files[key.replace('Url','')]">
                <button type="button" class="ghost" @click="openEditor(key)">Editar / recortar</button>
              </div>
            </div>
          </div>
          <div class="extra-images">
            <div class="label-row">
              <span>Imágenes adicionales</span>
              <button type="button" class="ghost add-inline" @click="addExtraImage">+ Agregar</button>
            </div>
            <p class="muted small">Para inserts, cancioneros, posters, fotos de concierto u otros extras.</p>
            <div v-if="extraImages.length" class="extra-grid">
              <div class="upload" v-for="item in extraImages" :key="item.id">
                <label>
                  <span>Nombre</span>
                  <input v-model="item.name" type="text" placeholder="Ej: Cancionero, Poster, Insert 1..." />
                </label>
                <label class="ghost file-upload">
                  <span>{{ item.file ? 'Cambiar archivo' : 'Elegir archivo' }}</span>
                  <input type="file" accept="image/*" @change="onExtraImageFileChange($event, item)" />
                </label>
                <div class="upload-actions">
                  <button type="button" class="ghost" @click="startUploadCameraForExtra(item.id)">Usar cámara</button>
                </div>
                <div
                  v-if="uploadCameraActive && uploadCameraMode === 'extra' && uploadExtraImageId === item.id"
                  class="cam-preview"
                >
                  <video ref="uploadVideo" class="cam-video" autoplay muted playsinline />
                  <div class="cam-actions">
                    <button type="button" class="ghost" @click="captureUploadFrame">Capturar</button>
                    <button type="button" class="ghost danger" @click="stopUploadCamera">Cerrar cámara</button>
                  </div>
                </div>
                <div v-if="item.url || item.previewUrl" class="thumb-wrapper">
                  <button
                    v-if="item.url"
                    type="button"
                    class="thumb-button"
                    @click="openImagePreview(item.url, item.name || 'Imagen adicional')"
                  >
                    <img :src="item.url" class="thumb" alt="Imagen adicional guardada" />
                  </button>
                  <img v-else :src="item.previewUrl" class="thumb" alt="Vista previa imagen adicional" />
                  <button
                    type="button"
                    class="thumb-remove"
                    :disabled="removingImageKey === item.id"
                    @click="removeExtraImage(item)"
                    :aria-label="`Eliminar ${item.name || 'imagen adicional'}`"
                  >
                    ×
                  </button>
                </div>
                <p v-if="item.file" class="muted small">Nueva imagen lista para guardar.</p>
                <div class="edit-actions" v-if="item.file">
                  <button type="button" class="ghost" @click="openExtraEditor(item)">Editar / recortar</button>
                </div>
              </div>
            </div>
            <p v-else class="muted small">Aún no has agregado imágenes adicionales.</p>
          </div>
          <p v-if="uploadCameraError" class="alert error inline">{{ uploadCameraError }}</p>
        </div>
      </div>

      <div v-if="error" class="alert error">{{ error }}</div>
      <div v-if="success" class="alert success">{{ success }}</div>
      <div class="actions actions--bottom">
        <button class="ghost" type="button" @click="goBack">Volver</button>
        <button type="button" :disabled="saving || loading" @click="handleSave">
          {{ saving ? 'Guardando...' : isNew ? 'Crear LP' : 'Guardar cambios' }}
        </button>
      </div>
    </section>
  </main>
</template>

<style scoped>
.page {
  max-width: 1240px;
  margin: 0 auto;
  padding: var(--heading-space) clamp(.65rem, 2vw, 1.5rem) 1.5rem;
}
select {
  border: 1px solid var(--input-border, #d1d5db);
  border-radius: 10px;
  padding: 0.55rem 0.65rem;
  font-size: 1rem;
  background: var(--input-bg, #fff);
}
.page__header > div:first-child {
  flex: 1 1 24rem;
  min-width: 0;
}
.page__header {
  display: flex;
  justify-content: space-between;
  gap: .65rem;
  flex-wrap: wrap;
  align-items: flex-start;
}
.eyebrow {
  letter-spacing: 0.04em;
  text-transform: uppercase;
  font-size: 0.8rem;
  color: var(--muted, #6b7280);
  margin: 0 0 0.25rem;
}
.muted {
  margin: 0;
  color: var(--muted, #6b7280);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}
.actions--bottom {
  margin-top: 0.75rem;
  justify-content: flex-end;
  flex-wrap: wrap;
}
.edit-actions {
  margin-top: 0.4rem;
}
button {
  border: 1px solid #0ea5e9;
  background: var(--action-bg, #0ea5e9);
  color: #fff;
  border-radius: 10px;
  padding: 0.65rem 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: transform 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
}
button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
button:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 10px 20px rgba(14, 165, 233, 0.2);
}
.ghost {
  background: transparent;
  color: var(--brass, #0ea5e9);
  border: 1px solid var(--blue-border, #cfeefd);
}
.ghost.danger {
  border-color: var(--danger-border, #fecdd3);
  color: var(--danger, #b91c1c);
  background: var(--danger-bg, #fff5f5);
}
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: .65rem;
  margin-top: .85rem;
}
.card {
  background: var(--panel-bg, #ffffff);
  border: 1px solid var(--panel-border, #e5e7eb);
  border-radius: 16px;
  padding: 1.25rem;
  box-shadow: 0 14px 35px rgba(15, 23, 42, 0.06);
}
.card--collapsible {
  padding: .3rem clamp(.7rem, 1.5vw, 1.1rem);
}
.card__toggle h2, .recognition-header h2 {
  font-size: 1.1rem;
  margin: 0;
}
.card__toggle > span {
  font-size: .8rem;
  color: var(--muted, #64748b);
}
.card__toggle {
  display: flex;
  justify-content: space-between;
  align-items: center;
  cursor: pointer;
  min-height: 44px;
}
.card.accent {
  padding: .75rem 1rem;
  background: var(--tint, #f0f9ff);
  border-color: var(--blue-border, #bae6fd);
}
.page__header .actions:has(.recognition-toggle) button {
  padding-inline: 0.6rem;
}
.recognition-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}
.recognition-header {
  display: flex;
  justify-content: space-between;
  gap: .35rem 1rem;
  flex-wrap: wrap;
  align-items: center;
}
.recognition-controls {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  align-items: center;
}
.recognized {
  margin-top: 0.85rem;
  padding: 0.85rem 1rem;
  border: 1px solid var(--blue-border, #dbeafe);
  border-radius: 12px;
  background: var(--panel-bg, #fff);
  display: grid;
  gap: 0.75rem;
}
.recognized__summary h3 {
  margin: 0.15rem 0 0.25rem;
}
.recognized__actions {
  display: flex;
  justify-content: flex-end;
}
.recognized__tracks ul {
  list-style: none;
  padding: 0;
  margin: 0.4rem 0 0;
  display: grid;
  gap: 0.45rem;
}
.selected-files {
  margin-top: 0.6rem;
  padding: 0.5rem 0.75rem;
  border: 1px dashed var(--input-border, #cbd5e1);
  border-radius: 10px;
  background: var(--subtle-bg, #f8fafc);
}
.selected-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.recognition-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 0.75rem;
  margin-top: 0.5rem;
}
.recognition-item {
  display: grid;
  grid-template-columns: 96px 1fr;
  gap: 0.6rem;
  align-items: start;
  padding: 0.5rem;
  border-radius: 10px;
  border: 1px solid var(--panel-border, #e5e7eb);
  background: var(--panel-bg, #fff);
}
.recognition-thumb {
  width: 96px;
  height: 96px;
  object-fit: cover;
  border-radius: 8px;
  border: 1px solid var(--panel-border, #e5e7eb);
  background: var(--subtle-bg, #f8fafc);
}
.recognition-meta .name {
  margin: 0;
  font-size: 0.9rem;
  color: var(--paper, #0f172a);
  word-break: break-word;
}
.recognition-actions {
  margin-top: 0.4rem;
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
}
.selected-files ul {
  margin: 0.25rem 0 0;
  padding-left: 1rem;
}
.selected-files li {
  color: var(--paper, #0f172a);
}
.cam-preview {
  margin-top: 0.75rem;
  border: 1px solid var(--blue-border, #dbeafe);
  border-radius: 12px;
  padding: 0.75rem;
  background: var(--panel-bg, #fff);
}
.cam-video {
  width: 100%;
  max-width: 420px;
  border-radius: 12px;
  border: 1px solid var(--input-border, #cbd5e1);
}
.cam-actions {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.5rem;
}
.upload-actions {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-top: 0.4rem;
}
.file-upload {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  cursor: pointer;
  padding: 0.5rem 0.9rem;
}
.file-upload input {
  display: none;
}
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.4);
  display: grid;
  place-items: center;
  z-index: 50;
  padding: 1rem;
}
.modal {
  background: var(--panel-bg, #fff);
  border-radius: 16px;
  padding: 1rem;
  max-width: 720px;
  width: 100%;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 20px 60px rgba(15, 23, 42, 0.25);
}
.modal__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
}
.modal__body {
  display: grid;
  gap: 0.75rem;
  overflow: auto;
}
.modal-image {
  width: 100%;
  max-height: 75vh;
  object-fit: contain;
  border-radius: 12px;
  border: 1px solid var(--panel-border, #e5e7eb);
  background: var(--subtle-bg, #f8fafc);
}
.edit-preview {
  width: auto;
  max-width: 100%;
  height: auto;
  max-height: 360px;
  border-radius: 12px;
  border: 1px solid var(--panel-border, #e5e7eb);
  background: var(--subtle-bg, #f8fafc);
  display: block;
}
.edit-container {
  position: relative;
  display: inline-block;
  margin: 0 auto;
  max-width: 100%;
}
.selection-overlay {
  position: absolute;
  border: 2px dashed #0ea5e9;
  background: rgba(14, 165, 233, 0.1);
  transform: translate(-50%, -50%);
  pointer-events: none;
}
.modal__controls {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 0.4rem;
  align-items: end;
}
.desktop-only {
  display: block;
}
@media (max-width: 640px) {
  .modal {
    max-width: none;
    height: 100vh;
    border-radius: 0;
    padding: 0.75rem;
  }
  .modal__body {
    flex: 1;
  }
  .modal__controls {
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: 0.35rem;
  }
  .desktop-only {
    display: none;
  }
}
.duplicates {
  margin-top: 0.9rem;
  padding: 0.85rem 1rem;
  border: 1px dashed var(--input-border, #cbd5e1);
  border-radius: 12px;
  background: var(--subtle-bg, #f8fafc);
}
.duplicate-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.4rem;
}
.tag {
  background: var(--tag-bg, #eef2ff);
  color: var(--tag-text, #4338ca);
  border-radius: 999px;
  padding: 0.35rem 0.7rem;
  font-size: 0.9rem;
  border: 1px solid var(--tag-border, #e0e7ff);
  display: inline-block;
}
.tag--location {
  background: var(--success-bg, #ecfdf3);
  color: var(--success, #166534);
  border-color: var(--success-border, #bbf7d0);
}
.tag-list {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
}
.grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: .65rem .85rem;
  padding: .25rem 0 .75rem;
}
.grid > * {
  min-width: 0;
  overflow-wrap: anywhere;
}
.grid > .paired {
  grid-column: 1 / -1;
}
.grid :is(input, select, textarea) {
  min-width: 0;
  max-width: 100%;
}
.grid .inline-field :is(input[type="text"], select) {
  flex: 1 1 8rem;
}
.grid .inline-field button {
  padding-inline: .65rem;
}
.grid textarea {
  resize: vertical;
}
@media (min-width: 740px) {
  .grid {
    grid-template-columns: repeat(12, minmax(0, 1fr));
  }
  .grid > * { grid-column: span 3; }
  .grid > .paired { grid-column: span 6; }
  .grid > .full { grid-column: 1 / -1; }
}
@media (min-width: 960px) {
  .grid > .short { grid-column: span 2; }
  .grid > :is(.album, .wide) { grid-column: span 4; }
}
@media (max-width: 959px) {
  .grid { gap: .55rem .6rem; }
  .grid > label > span:first-child { font-size: .875rem; }
  .grid .inline-field button { padding-inline: .5rem; }
}
@media (max-width: 640px) {
  .page__header > div:first-child { flex: none; width: 100%; }
  .page__header h1 { font-size: 1.45rem; }
  .grid > :is(.album, .artist) { grid-column: 1 / -1; }
}
label {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  font-size: 0.95rem;
  color: var(--paper, #0f172a);
}
.location-palette {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: .55rem;
  margin: .4rem 0 0;
}
.location-palette .location-swatch {
  width: 1.8rem;
  height: 1.8rem;
  border-radius: 50%;
  padding: 0;
  border: 1px solid var(--input-border, #0f172a33);
}
.location-swatch[aria-pressed="true"], .location-swatch:focus-visible {
  outline: 2px solid #0284c7;
  outline-offset: 2px;
}
.inline-field {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
  align-items: center;
}
input,
textarea {
  border: 1px solid var(--input-border, #d1d5db);
  border-radius: 10px;
  padding: 0.65rem 0.75rem;
  font-size: 1rem;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
  background: var(--input-bg, #fff);
}
input:focus,
textarea:focus {
  outline: none;
  border-color: #0ea5e9;
  box-shadow: 0 0 0 4px rgba(14, 165, 233, 0.15);
}
.full {
  grid-column: 1 / -1;
}
.tracks-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.tracks-actions {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.tracklist {
  padding-left: 1.1rem;
  margin: 0.6rem 0 0;
  display: grid;
  gap: 0.5rem;
}
.tracklist.editable {
  padding-left: 0;
  list-style: none;
}
.track-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 0.5rem;
  padding: 0.75rem;
  border: 1px solid var(--panel-border, #e5e7eb);
  border-radius: 12px;
  background: var(--subtle-bg, #f8fafc);
  align-items: end;
}
.tracklist li.drag-over .track-row {
  border-color: var(--blue-border, #93c5fd);
  background: var(--tint, #eff6ff);
}
.track-actions {
  display: flex;
  gap: 0.35rem;
  align-items: center;
  flex-wrap: wrap;
}
.track-actions button {
  padding: 0.45rem 0.6rem;
}
.drag-handle {
  cursor: grab;
}
.drag-handle:active {
  cursor: grabbing;
}
.track-row .mini input {
  max-width: 90px;
}
.track-row .wide {
  grid-column: span 2;
}
.track-row button.danger {
  border-color: var(--danger-border, #fecdd3);
  color: var(--danger, #b91c1c);
  background: var(--danger-bg, #fff5f5);
}
.track-line {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.track-meta {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--paper, #111827);
}
.dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: #9ca3af;
  display: inline-block;
}
.track-title {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  color: var(--paper, #111827);
}
.composer {
  color: var(--muted, #6b7280);
}
.track-notes {
  margin: 0.15rem 0 0;
  color: var(--muted, #6b7280);
  font-size: 0.95rem;
}
.scan-container {
  margin-top: 0.35rem;
  border: 1px solid var(--panel-border, #e5e7eb);
  border-radius: 12px;
  padding: 0.5rem;
  background: var(--subtle-bg, #f8fafc);
}
.scan-video {
  width: 100%;
  max-width: 360px;
  border-radius: 10px;
  border: 1px solid var(--input-border, #cbd5e1);
}
.upload-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 0.75rem;
  margin-top: 1rem;
}
.upload-single {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 0.75rem;
  margin-top: 0.75rem;
}
.upload {
  border: 1px dashed var(--input-border, #cbd5e1);
  border-radius: 12px;
  padding: 0.85rem;
  background: var(--subtle-bg, #f8fafc);
}
.extra-images {
  margin-top: 1rem;
}
.extra-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 0.75rem;
  margin-top: 0.5rem;
}
.add-inline {
  padding: 0.35rem 0.7rem;
}
.thumb-wrapper {
  margin: 0.5rem 0;
  position: relative;
}
.thumb-button {
  border: none;
  padding: 0;
  background: transparent;
  cursor: pointer;
  width: 100%;
  text-align: left;
}
.thumb-remove {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 28px;
  height: 28px;
  border-radius: 999px;
  border: 1px solid var(--danger-border, #fecdd3);
  background: var(--danger-bg, #fff5f5);
  color: var(--danger, #b91c1c);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1.1rem;
  line-height: 1;
  padding: 0;
}
.thumb-remove:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.thumb {
  width: 100%;
  max-height: 180px;
  object-fit: cover;
  border-radius: 10px;
  border: 1px solid var(--panel-border, #e5e7eb);
  display: block;
}
.label-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.4rem;
  color: var(--paper, #0f172a);
  font-weight: 600;
}
.label-row a {
  font-size: 0.9rem;
  color: var(--brass, #0ea5e9);
}
.muted.small {
  font-size: 0.9rem;
  margin-top: 0.4rem;
}
.alert {
  padding: 0.9rem 1rem;
  border-radius: 12px;
  font-weight: 600;
}
.error-text {
  color: var(--danger, #b91c1c);
}
.alert.inline {
  margin-top: 0.4rem;
}
.alert.error {
  background: var(--danger-bg, #fef2f2);
  border: 1px solid var(--danger-border, #fecdd3);
  color: var(--danger, #b91c1c);
}
.alert.success {
  background: var(--success-bg, #ecfdf3);
  border: 1px solid var(--success-border, #bbf7d0);
  color: var(--success, #15803d);
}
.empty {
  text-align: center;
  color: var(--muted, #6b7280);
  padding: 2rem 0;
}

@media (max-width: 640px) {
  .page__header {
    flex-direction: column;
    align-items: flex-start;
  }
  .actions {
    flex-wrap: wrap;
    width: 100%;
    justify-content: flex-start;
  }
  .recognition-item {
    grid-template-columns: 1fr;
  }
  .recognition-thumb {
    width: 100%;
    height: auto;
    max-height: 180px;
  }
}
</style>
