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
    <header class="page__header">
      <div>
        <h1>Laboratorio Bluetooth</h1>
        <p class="muted">Comprueba si el Sound Burger AT-SB727 aparece como entrada de audio y el JBL GO 4 como salida. Esta página no graba ni envía audio.</p>
      </div>
      <button class="download" type="button" @click="download">Descargar diagnóstico</button>
    </header>

    <section>
      <h2><span>01</span> Navegador</h2>
      <div class="grid capabilities">
        <div v-for="(ok, label) in capabilities" :key="label">
          {{ label }}
          <b class="state" :class="{ ok }">{{ ok ? 'Disponible' : 'No disponible' }}</b>
        </div>
      </div>
      <p role="status">{{ available }}</p>
    </section>

    <section>
      <h2><span>02</span> Entradas y salidas</h2>
      <div class="grid">
        <div v-for="(list, title) in { Entradas: inputs, Salidas: outputs }" :key="title">
          <b>{{ title }}</b>
          <p v-if="!list.length" class="muted">Sin puertos visibles</p>
          <p v-for="(port, i) in list" :key="i">{{ port.label || 'Nombre oculto' }}</p>
        </div>
      </div>
      <p role="status">{{ audioStatus }}</p>
      <div class="actions">
        <button type="button" class="refresh" @click="refresh">Actualizar</button>
        <button type="button" class="mic" :disabled="scanning || !media?.getUserMedia" @click="audio(true)">Autorizar micrófono para ver nombres</button>
      </div>
      <small>Al autorizar, el micrófono se abre y se cierra de inmediato. También puedes revisar Ajustes del Sistema → Sonido → Entrada.</small>
    </section>

    <section>
      <h2><span>03</span> Servicios Bluetooth LE</h2>
      <p>Selecciona un equipo en Chrome. Se consultan solo los servicios y características GATT autorizados, sin escribir datos. La conexión de prueba se cierra al terminar.</p>
      <div class="actions">
        <button v-for="(_, target) in known" :key="target" type="button" class="bluetooth"
          :disabled="busy || !bt?.requestDevice" @click="explore(target)">Buscar {{ target }}</button>
      </div>
      <p v-if="busy" role="status">Esperando al dispositivo…</p>
      <small>El selector BLE no muestra todos los equipos de audio clásico. Detectar un servicio GATT tampoco confirma que la Mac reciba música por A2DP.</small>
      <details v-for="s in services" :key="s.uuid">
        <summary>{{ s.uuid }}</summary>
        <p v-if="s.error">{{ s.error }}</p>
        <p v-for="c in s.characteristics" :key="c.uuid">{{ c.uuid }} · {{ c.read ? 'Lectura' : '' }} {{ c.notify ? 'Avisos' : '' }} {{ c.write ? 'Escritura' : '' }}</p>
      </details>
      <p v-for="(event,i) in events" :key="i" class="event"><time>{{ event.time }}</time> {{ event.message }}</p>
    </section>
  </main>
</template>

<style scoped>
main {
  max-width: 1080px;
  margin: auto;
  padding: var(--heading-space) 1.5rem 3rem;
  overflow-wrap: anywhere;
}
.page__header {
  display: flex;
  align-items: flex-start;
  gap: 1rem;
  flex-wrap: wrap;
}
.page__header > div { flex: 1 1 32rem; }
.muted, small, time { color: var(--muted, #526176); }
section {
  margin-top: 1rem;
  padding: 1.25rem;
  background: var(--panel-bg, white);
  border: 1px solid var(--panel-border, #e5e7eb);
  border-radius: 16px;
  box-shadow: 0 4px 16px #0f172a08;
}
h2, h2 span, .state, button {
  display: flex;
  align-items: center;
  gap: .55rem;
}
h2 { margin: 0 0 .9rem; font-size: 1.2rem; }
h2 span {
  padding: .25rem .5rem;
  font-size: .85rem;
  color: var(--brass, #0369a1);
  background: var(--tint, #eaf6ff);
  border-radius: 8px;
}
.grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: .75rem;
}
.capabilities { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.grid > div {
  padding: .75rem 1rem;
  background: var(--subtle-bg, #f5f7fb);
  border-radius: 10px;
}
p, small, details { margin: .75rem 0 0; }
.grid p, .state { margin-top: .25rem; }
small { display: block; font-size: .9rem; }
.state {
  color: var(--danger, #b91c1c);
  --icon: url('bootstrap-icons/icons/x-circle-fill.svg');
}
.ok {
  color: var(--success, #157348);
  --icon: url('bootstrap-icons/icons/check-circle-fill.svg');
}
.actions { display: flex; flex-wrap: wrap; gap: .65rem; margin-top: .85rem; }
button {
  justify-content: center;
  min-height: 44px;
  padding: .55rem .9rem;
  font: inherit;
  font-weight: 600;
  line-height: 1.35;
  background: var(--action-bg, #0369a1);
  color: white;
  border: 1px solid transparent;
  border-radius: 10px;
  cursor: pointer;
}
button:hover:enabled { background: var(--action-hover, #075985); }
.refresh {
  background: transparent;
  border-color: var(--blue-border, #bae6fd);
  color: var(--brass, #0369a1);
  --icon: url('bootstrap-icons/icons/arrow-clockwise.svg');
}
.refresh:hover:enabled { background: var(--tint, #f0f9ff); }
button:disabled { background: var(--subtle-bg, #f1f5f9); color: var(--muted, #526176); cursor: not-allowed; }
.download { --icon: url('bootstrap-icons/icons/download.svg'); }
.mic { --icon: url('bootstrap-icons/icons/mic.svg'); }
.bluetooth { --icon: url('bootstrap-icons/icons/bluetooth.svg'); }
button::before, .state::before {
  content: '';
  flex: 0 0 1em;
  height: 1em;
  background: currentColor;
  -webkit-mask: var(--icon) center / contain no-repeat;
  mask: var(--icon) center / contain no-repeat;
}
details, .event { border-top: 1px solid var(--panel-border, #e5e7eb); padding-top: .75rem; }
summary { color: var(--brass, #0369a1); cursor: pointer; }
time { margin-right: .5rem; }
@media (max-width: 820px) {
  .capabilities { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 560px) {
  main { padding-inline: 1rem; }
  section { padding: 1rem; }
  .grid:not(.capabilities) { grid-template-columns: 1fr; }
  .grid > div { padding: .65rem; }
  .capabilities { font-size: .875rem; gap: .5rem; }
  .state { gap: .3rem; }
  button { width: 100%; }
}
</style>
