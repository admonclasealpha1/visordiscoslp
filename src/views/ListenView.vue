<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave, useRoute } from 'vue-router'
import { useLpStore } from '@/stores/lp'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '@/services/firebase'
import { registerPlay } from '@/services/playCountService'
import { createSession, extension, identify, recorderFor, sample } from '@/services/listening'

const route = useRoute()
const store = useLpStore()
const lp = ref(null)
const state = ref('idle')
const busy = computed(() => state.value !== 'idle')
const recognize = ref(false)
const automatic = ref(false)
const token = ref('')
const elapsed = ref(0)
const audio = ref('')
const manifest = ref('')
const suffix = ref('')
const error = ref('')
const status = ref('')
const play = ref('')
const cues = ref([])
const unsaved = ref(false)
const name = computed(() => (lp.value?.album || 'DiscoLP').replace(/[/\\]/g, '-'))
const clock = seconds => [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':')
let stream, recorder, timer, controller, session, started
let disposed = false
const owner = auth.currentUser?.uid
const unsubscribe = onAuthStateChanged(auth, user => {
  if (user?.uid !== owner) {
    dispose()
    lp.value = null
    token.value = ''
    cues.value = []
  }
})

function clearFiles() {
  for (const file of [audio, manifest]) {
    if (file.value) URL.revokeObjectURL(file.value)
    file.value = ''
  }
  unsaved.value = false
}

function release() {
  clearInterval(timer)
  controller?.abort()
  stream?.getTracks().forEach(track => track.stop())
  stream = null
}

function stop() {
  if (state.value !== 'recording') return
  state.value = 'stopping'
  if (recorder.state !== 'inactive') recorder.stop()
  release()
}

async function listen(signal) {
  let attempts = 0
  let pending = false
  async function check() {
    if (pending || signal.aborted) return
    if (!token.value.trim() && attempts >= 10) {
      status.value = 'Fin de las 10 consultas de prueba. La grabación continúa.'
      clearInterval(interval)
      return
    }
    pending = true
    const seconds = elapsed.value
    try {
      status.value = 'Escuchando una muestra…'
      const clip = await sample(stream, signal)
      if (signal.aborted) return
      attempts++
      const song = await identify(clip, token.value.trim(), signal)
      if (signal.aborted) return
      if (song) {
        const result = session.recognize(song, seconds)
        cues.value = [...session.cues]
        status.value = song.artist + ' · ' + song.title
        await result
      } else status.value = 'Sin coincidencia. Se intentará de nuevo.'
    } catch (err) {
      if (signal.aborted) return
      clearInterval(interval)
      status.value = 'Reconocimiento detenido. ' + err.message + ' La grabación continúa.'
    } finally {
      pending = false
    }
  }
  const interval = setInterval(check, 60000)
  signal.addEventListener('abort', () => clearInterval(interval), { once: true })
  await check()
}

async function start() {
  if (!lp.value || busy.value) return
  if (unsaved.value && !confirm('¿Descartar la grabación anterior y comenzar otra?')) return
  error.value = ''
  state.value = 'starting'
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      throw new Error('Este navegador no permite grabar aquí. Usa HTTPS y un navegador actualizado.')
    }
    stream = await navigator.mediaDevices.getUserMedia({ audio: {
      echoCancellation: false, noiseSuppression: false, autoGainControl: false,
    } })
    if (disposed) return release()
    recorder = recorderFor(stream)
    const chunks = []
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
    recorder.onerror = () => { error.value = 'Se interrumpió la captura. Revisa el audio disponible.'; stop() }
    recorder.onstop = () => {
      release()
      if (disposed) return
      state.value = 'idle'
      status.value = ''
      token.value = ''
      if (!chunks.length) {
        error.value = 'El micrófono no entregó audio.'
        return
      }
      const type = chunks[0].type || recorder.mimeType
      suffix.value = extension(type)
      audio.value = URL.createObjectURL(new Blob(chunks, { type }))
      const report = { lpId: lp.value.id, album: lp.value.album, artist: lp.value.artist,
        startedAt: new Date(started).toISOString(), detections: cues.value }
      manifest.value = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }))
      unsaved.value = true
    }
    recorder.start(5000)
    clearFiles()
    play.value = ''
    cues.value = []
    const countEnabled = automatic.value && recognize.value
    const current = createSession(lp.value, async record => {
      if (!countEnabled) return
      play.value = 'Registrando reproducción…'
      try {
        await registerPlay({ ...record, title: record.album })
        if (current === session) play.value = 'Reproducción registrada.'
      } catch {
        if (current === session) play.value = 'No se pudo confirmar el registro. Revisa el contador.'
      }
    })
    session = current
    controller = new AbortController()
    started = Date.now()
    elapsed.value = 0
    state.value = 'recording'
    stream.getAudioTracks()[0].onended = stop
    timer = setInterval(() => { elapsed.value = Math.floor((Date.now() - started) / 1000) }, 1000)
    if (recognize.value) listen(controller.signal)
  } catch (err) {
    release()
    state.value = 'idle'
    error.value = err.name === 'NotAllowedError' ? 'Permite usar el micrófono para grabar.' : err.message
  }
}

const warn = event => {
  if (busy.value || unsaved.value) {
    event.preventDefault()
    event.returnValue = ''
  }
}
onMounted(async () => {
  window.addEventListener('beforeunload', warn)
  try { lp.value = await store.fetchById(route.params.id) }
  catch { error.value = 'No se pudo abrir el disco. Revisa tu acceso.' }
})
onBeforeRouteLeave(() => disposed || auth.currentUser?.uid !== owner ||
  (!busy.value && !unsaved.value) || confirm('Al salir perderás el audio sin descargar. ¿Salir?'))
function dispose() {
  disposed = true
  stop()
  release()
  clearFiles()
  window.removeEventListener('beforeunload', warn)
}
onBeforeUnmount(() => {
  unsubscribe()
  dispose()
})
</script>

<template>
  <main class="listen">
    <router-link to="/estanteria" exact-active-class="active">← Estantería 3D</router-link>
    <h1>Escuchar y grabar</h1>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="lp">
      <section class="deck">
        <img v-if="lp.coverFrontUrl" :src="lp.coverFrontUrl" alt="" />
        <div>
          <h2>{{ lp.album || 'Disco sin título' }}</h2>
          <div>{{ lp.artist }} · {{ lp.locationCode }}</div>
          <strong :class="{ live: busy }">{{ clock(elapsed) }}</strong>
        </div>
      </section>
      <section>
        <p>Deja el tocadiscos conectado al parlante Bluetooth. El micrófono grabará la música y el sonido ambiente. Mantén esta pantalla abierta y el dispositivo desbloqueado.</p>
        <fieldset :disabled="busy">
          <label><input type="checkbox" v-model="recognize" /> Identificar canciones con AudD</label>
          <template v-if="recognize">
            <p>Se enviarán 10 segundos de audio cada minuto a AudD, incluidas posibles voces. El modo de prueba tiene un límite de 10 consultas diarias. Tu propia clave puede generar cargos.</p>
            <label>Clave personal opcional
              <input type="password" v-model="token" autocomplete="off" placeholder="Modo de prueba" />
            </label>
            <label><input type="checkbox" v-model="automatic" /> Registrar una reproducción por sesión cuando coincidan artista y título con una pista única del disco.</label>
            <small v-if="automatic">Solo tú puedes consultar tus reproducciones. El registro no incluye correos ni audio.</small>
            <p v-if="!lp.tracks?.length">Este disco no tiene pistas para comparar. Puedes identificar música, pero no se sumarán reproducciones.</p>
          </template>
        </fieldset>
        <button v-if="!busy" @click="start">Iniciar grabación</button>
        <button v-else :disabled="state !== 'recording'" @click="stop">{{ state === 'recording' ? 'Detener y revisar' : 'Preparando…' }}</button>
        <p role="status">{{ status }} {{ play }}</p>
        <template v-if="audio">
          <audio controls :src="audio" />
          <p>El audio está en memoria. Descárgalo antes de cerrar esta página.</p>
          <a class="download" :href="audio" :download="name + '.' + suffix" @click="unsaved = false">Descargar audio</a>
          <a :href="manifest" :download="name + '.json'">Descargar ficha de la sesión</a>
        </template>
      </section>
      <section v-if="cues.length">
        <h2>Canciones identificadas</h2>
        <p>Los tiempos indican la muestra detectada y son aproximados.</p>
        <p v-for="cue in cues" :key="cue.seconds">
          <b>{{ clock(cue.seconds) }} · {{ cue.title }}</b> — {{ cue.artist }}<br />
          {{ cue.matched ? 'En este disco · ' + cue.side + ' ' + cue.number : 'Sin coincidencia única en este disco' }}
        </p>
      </section>
    </template>
  </main>
</template>

<style scoped>
.listen { margin:auto; max-width:700px; padding:var(--heading-space) 1rem 2rem; color:var(--paper, #192e39) }
h1 { margin:var(--heading-space) 0; line-height:1.2; letter-spacing:-.04em }
section { background:var(--panel-bg, white); border:1px solid var(--panel-border, #dce3e9); padding:1.2rem; border-radius:18px; margin:1rem 0 }
.deck { display:flex; align-items:center; gap:1rem; background:#132c34; color:#fff }
.deck img { width:28%; aspect-ratio:1; object-fit:cover; border-radius:8px }
.deck h2 { margin:0; overflow-wrap:anywhere }
strong { display:block; font:2rem monospace; margin-top:.6rem; color:#ffdb9c }
.live:before { content:'● '; color:#ff795e }
fieldset { border:0; padding:0; margin:0; min-width:0 }
label { display:block; margin:.8rem 0; font-weight:600 }
input[type=password] { display:block; padding:.6rem; width:100% }
input[type=checkbox] { accent-color:var(--teal-text, #11655d) }
button,.download { display:inline-block; border:0; background:#11655d; color:white; padding:.85rem 1rem; border-radius:10px; font-weight:bold; cursor:pointer; margin:.5rem .75rem .5rem 0 }
audio { width:100%; margin-top:1rem }
a { color:var(--teal-text, #11655d); font-weight:600 }
[role=alert], small { color:var(--danger, #97351e) }
</style>
