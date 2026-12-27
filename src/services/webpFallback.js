import encode, { init } from '@jsquash/webp/encode.js'
import standard from '@jsquash/webp/codec/enc/webp_enc.wasm?url'
import simd from '@jsquash/webp/codec/enc/webp_enc_simd.wasm?url'

// WebKit puede devolver PNG aunque se solicite WebP. El codificador se carga localmente.
let ready
export async function encodeWebp(pixels, quality) {
  ready ??= init({ locateFile: name => name.includes('simd') ? simd : standard })
  await ready
  const bytes = await encode(pixels, { quality: Math.round(quality * 100) })
  return new Blob([bytes], { type: 'image/webp' })
}
