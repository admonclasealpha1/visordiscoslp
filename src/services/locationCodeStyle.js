export function locationCodeStyle(value) {
  const color = String(value ?? '').trim()
  if (!/^#[0-9a-f]{6}$/i.test(color)) return undefined

  // Compara el contraste de negro y blanco con la luminancia del color guardado.
  const [r, g, b] = color.slice(1).match(/../g).map(hex => {
    const channel = parseInt(hex, 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return { background: color, color: luminance > 0.179 ? '#000' : '#fff' }
}
