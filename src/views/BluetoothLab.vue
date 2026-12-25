<script setup>
import { computed, ref, onBeforeUnmount, onMounted } from 'vue'

const bt = navigator.bluetooth
const media = navigator.mediaDevices
const available = ref('Comprobando…')
const devices = ref([])
const audioStatus = ref('')
const events = ref([])
const services = ref([])
const busy = ref(false)
const scanning = ref(false)
let disposed = false
let device
const capabilities = {
  'Contexto seguro': window.isSecureContext,
  'Web Bluetooth': !!bt?.requestDevice,
  'Web Audio': !!window.AudioContext,
  MediaRecorder: !!window.MediaRecorder,
}
const known = { 'JBL GO 4': ['JBL Go 4','JBL GO 4','JBL Go4','JBL GO4'], 'Sound Burger': ['AT-SB','Sound Burger','Audio-Technica'] }
const allowed = [0x1800, 0x1801, 0x180a, 0x180f, 0x184e, 0x1850]
const inputs = computed(() => devices.value.filter(d => d.kind === 'audioinput'))
const outputs = computed(() => devices.value.filter(d => d.kind === 'audiooutput'))
function log(message) {
  events.value.unshift({ time: new Date().toLocaleTimeString(), message })
}

async function check() {
  try {
    available.value = !bt?.getAvailability ? 'Sin consulta de adaptador' :
      await bt.getAvailability() ? 'Disponible para BLE' : 'BLE no disponible'
  } catch { available.value = 'Acceso restringido' }
}

async function audio(permission = false) {
  scanning.value = true
  try {
    if (permission) {
      const stream = await media.getUserMedia({ audio: true })
      stream.getTracks().forEach(t => t.stop())
    }
    devices.value = (await media.enumerateDevices()).filter(d => d.kind.startsWith('audio'))
      .map(({kind, label}) => ({ kind, label }))
    audioStatus.value = devices.value.some(d => d.label) ? 'Puertos visibles para este navegador.' :
      'El navegador oculta los nombres. Puedes autorizar una comprobación breve.'
    if (permission) log('Comprobación de audio terminada. Micrófono cerrado.')
  } catch (err) { audioStatus.value = 'No se pudo consultar el audio · ' + err.name }
  finally { scanning.value = false }
}

function release() {
  if (device?.gatt?.connected) device.gatt.disconnect()
  device = null
}

async function explore(target) {
  busy.value = true
  services.value = []
  try {
    device = await bt.requestDevice({
      filters: known[target].map(namePrefix => ({ namePrefix })),
      optionalServices: allowed,
    })
    if (disposed) return
    log(target + ' · elegido en el selector BLE')
    const server = await device.gatt.connect()
    if (disposed) { server.disconnect(); return }
    const list = await server.getPrimaryServices()
    for (const service of list) {
      if (disposed) return
      const row = { uuid: service.uuid, characteristics: [] }
      try {
        row.characteristics = (await service.getCharacteristics()).map(c => ({
          uuid: c.uuid, read: c.properties.read, notify: c.properties.notify, write: c.properties.write,
        }))
      } catch (err) { row.error = err.name }
      services.value.push(row)
    }
    log(target + ' · servicios GATT accesibles: ' + list.length)
  } catch (err) {
    log(target + ' · ' + (err.name === 'NotFoundError' ? 'Sin selección o sin servicios accesibles' : err.name))
  } finally {
    release()
    busy.value = false
  }
}

function download() {
  const report = {
    date: new Date().toISOString(), capabilities, adapter: available.value,
    audio: devices.value.map(d => ({ kind: d.kind, label: d.label.replace(/(JBL Go 4|AT-SB727).*/i, '$1')
      .replace(/^(?!.*(?:JBL Go 4|AT-SB727)).+$/i, 'Otro dispositivo') })),
    services: services.value, events: events.value,
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }))
  a.download = 'discolp-bluetooth.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

function refresh() { audio(); check() }
onMounted(() => {
  refresh()
  media?.addEventListener('devicechange', refresh)
  bt?.addEventListener('availabilitychanged', check)
})
onBeforeUnmount(() => {
  disposed = true
  release()
  media?.removeEventListener('devicechange', refresh)
  bt?.removeEventListener('availabilitychanged', check)
})
</script>

<template>
  <main>
    <nav><router-link to="/">← Estantería 3D</router-link><button @click="download">Descargar diagnóstico</button></nav>
    <p class="kicker">DISCOLP · MAC</p>
    <h1>Laboratorio Bluetooth</h1>
    <p>Comprueba si el Sound Burger AT-SB727 aparece como entrada de audio y el JBL GO 4 como salida. Esta página no graba ni envía audio.</p>
    <section>
      <h2>01 · Navegador</h2>
      <div class="grid"><div v-for="(ok, label) in capabilities" :key="label">
        {{ label }} <b :class="{ok}">{{ ok ? 'Disponible' : 'No disponible' }}</b>
      </div></div>
      <p>{{ available }}</p>
    </section>
    <section>
      <h2>02 · Entradas y salidas</h2>
      <div class="grid">
        <div v-for="(list, title) in { Entradas: inputs, Salidas: outputs }" :key="title">
          <b>{{ title }}</b>
          <p v-if="!list.length">Sin puertos visibles</p>
          <p v-for="(port, i) in list" :key="i">{{ port.label || 'Nombre oculto' }}</p>
        </div>
      </div>
      <p role="status">{{ audioStatus }}</p>
      <button @click="refresh">Actualizar</button>
      <button :disabled="scanning || !media?.getUserMedia" @click="audio(true)">Autorizar micrófono para ver nombres</button>
      <small>La segunda opción abre y cierra el micrófono de inmediato. También puedes revisar Ajustes del Sistema → Sonido → Entrada.</small>
    </section>
    <section>
      <h2>03 · Servicios Bluetooth LE</h2>
      <p>Selecciona un equipo en Chrome. Se consultan solo los servicios y características GATT autorizados, sin escribir datos. La conexión de prueba se cierra al terminar.</p>
      <button v-for="(_, target) in known" :key="target" :disabled="busy || !bt?.requestDevice" @click="explore(target)">Buscar {{ target }}</button>
      <p v-if="busy">Esperando al dispositivo…</p>
      <p>El selector BLE no muestra todos los equipos de audio clásico. Detectar un servicio GATT tampoco confirma que la Mac reciba música por A2DP.</p>
      <details v-for="s in services" :key="s.uuid">
        <summary>{{ s.uuid }}</summary>
        <p v-if="s.error">{{ s.error }}</p>
        <p v-for="c in s.characteristics" :key="c.uuid">{{ c.uuid }} · {{ c.read ? 'Lectura' : '' }} {{ c.notify ? 'Avisos' : '' }} {{ c.write ? 'Escritura' : '' }}</p>
      </details>
      <p v-for="(event,i) in events" :key="i">{{ event.time }} · {{ event.message }}</p>
    </section>
  </main>
</template>

<style scoped>
main {max-width:850px;margin:auto;padding:1.5rem;color:var(--paper, #142f36);overflow-wrap:anywhere}
nav {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap}
h1 {font-size:clamp(2rem,5vw,3rem);line-height:1.1;margin:0;letter-spacing:-.04em}
.kicker {margin:2rem 0 .5rem;color:var(--teal-text, #11655d);font-weight:700;letter-spacing:.18em}
h2 {margin:0 0 1rem;font-size:1.25rem}
section {background:var(--panel-bg, white);border:1px solid var(--panel-border, #d9e4e7);border-radius:16px;padding:1.3rem;margin:1rem 0}
.grid {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:.7rem}
.grid div {background:var(--subtle-bg, #f1f6f7);border-radius:9px;padding:.85rem}
b {display:block}
.ok,a {color:var(--teal-text, #11655d)}
button {background:#11655d;border:0;border-radius:9px;color:white;padding:.8rem 1rem;font:inherit;cursor:pointer;margin:.25rem .5rem .25rem 0}
button:disabled {background:#667782;cursor:default}
small {display:block;margin-top:.65rem}
</style>
