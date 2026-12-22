import { functionsBase } from './firebase'
const VISION_ENDPOINT = functionsBase + '/visionExtract'

const normalize = (value) =>
  (value || '')
    .toString()
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

export const buildFingerprint = (payload = {}) => {
  const parts = [payload.artist, payload.album, payload.catalogNumber].map((v) => normalize(v))
  return parts.filter(Boolean).join('|')
}

const fileToDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })

export const extractMetadataFromImages = async (files, { signal } = {}) => {
  const fileArray = Array.isArray(files) ? files.filter(Boolean) : files ? [files] : []
  if (!fileArray.length) throw new Error('Debes adjuntar al menos una imagen para extraer datos.')
  if (fileArray.length > 3) throw new Error('Máximo 3 imágenes por solicitud.')
  const dataUrls = await Promise.all(fileArray.map((f) => fileToDataUrl(f)))

  const res = await fetch(VISION_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({ imageDataUrl: dataUrls[0], imageDataUrls: dataUrls }),
  })
  if (!res.ok) {
    const errorText = await res.text()
    throw new Error(`Error en vision endpoint: ${res.status} ${errorText}`)
  }
  const { result } = await res.json()
  if (!result) throw new Error('El endpoint de visión no devolvió datos.')
  return {
    ...result,
    informationSource: result.informationSource || 'vision',
    fingerprint: result.fingerprint || buildFingerprint(result),
  }
}
