const key = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

export function matchTrack(lp, song) {
  const title = key(song.title)
  const artist = key(song.artist)
  if (!title || !artist) return null
  const matches = (lp.tracks || []).filter(track => track &&
    key(track.title || track.name) === title && key(track.artist || lp.artist) === artist)
  return matches.length === 1 ? matches[0] : null
}

export function createSession(lp, savePlay) {
  let counted = false
  const cues = []
  return {
    cues,
    async recognize(song, seconds) {
      const track = matchTrack(lp, song)
      const last = cues.at(-1)
      if (!last || key(last.title) !== key(song.title) || key(last.artist) !== key(song.artist)) {
        cues.push({ seconds, title: song.title, artist: song.artist, matched: !!track,
          side: track?.side || '', number: track?.number ?? track?.trackNumber ?? '' })
      }
      if (track && !counted) {
        counted = true
        await savePlay(lp)
      }
    },
  }
}

export function recorderFor(stream) {
  const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus']
    .find(type => MediaRecorder.isTypeSupported(type))
  return new MediaRecorder(stream, mimeType ? { mimeType } : {})
}

export function extension(type) {
  if (type.includes('mp4')) return 'm4a'
  if (type.includes('ogg')) return 'ogg'
  return 'webm'
}

// Capture an independent file with its own container header for each query.
export function sample(stream, signal) {
  return new Promise((resolve, reject) => {
    const recorder = recorderFor(stream)
    const chunks = []
    const stop = () => {
      if (recorder.state !== 'inactive') recorder.stop()
    }
    recorder.ondataavailable = event => chunks.push(event.data)
    recorder.onerror = () => reject(new Error('No se pudo extraer la muestra.'))
    recorder.onstop = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
      resolve(new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type }))
    }
    recorder.start()
    const timer = setTimeout(stop, 10000)
    signal.addEventListener('abort', stop, { once: true })
  })
}

export async function identify(clip, token, signal) {
  if (!clip.size || signal.aborted) return null
  const form = new FormData()
  form.append('api_token', token || 'test')
  form.append('file', clip, 'sample.' + extension(clip.type))
  const response = await fetch('https://api.audd.io/', { method: 'POST', body: form, signal })
  if (!response.ok) throw new Error('AudD no está disponible.')
  const data = await response.json()
  if (data.status !== 'success') throw new Error('AudD rechazó la consulta. Revisa la clave y la cuota.')
  if (!data.result?.title) return null
  return { title: data.result.title, artist: data.result.artist || '' }
}
