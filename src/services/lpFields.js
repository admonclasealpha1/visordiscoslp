export const formats = ['Vinilo Long Play', 'Cassette', 'CD']

export const identifyFormat = (value) => {
  const text = String(value || '').trim().toLowerCase()
  if (/^(vinilo long play|vinilo|vinyl|lp|long play|33\s*(?:1[/⁄]3|⅓)(?: rpm)?(?: long play)?)$/.test(text)) return formats[0]
  if (['cassette', 'casete', 'cassete', 'audio cassette'].includes(text)) return formats[1]
  if (['cd', 'compact disc', 'disco compacto'].includes(text)) return formats[2]
  return ''
}

export const trimFields = (fields) =>
  Object.fromEntries(Object.entries(fields).map(([key, value]) => [
    key, typeof value === 'string' ? value.trimEnd() : value,
  ]))

export const normalizeLp = (lp) => ({
  ...trimFields(lp),
  tracks: Array.isArray(lp.tracks)
    ? lp.tracks.map(track => track && typeof track === 'object' ? trimFields(track) : track)
    : [],
})
