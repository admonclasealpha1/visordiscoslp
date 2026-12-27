<script setup>
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import CollectionBackup from '@/components/CollectionBackup.vue'
import RoomGallery from '@/components/RoomGallery.vue'
import CollectionStats from '@/components/CollectionStats.vue'
import { useShareStore } from '@/stores/share'
import { CATALOG_TTL_MS, useLpStore } from '@/stores/lp'
import { collectionDemo } from '@/services/firebase'
import { cachedCollection, loadCollection, saveCollection, preparePhoto, retryPhotoCleanup, syncEnabled } from '@/services/physicalCollection'
import CollectionPhoto from '@/components/CollectionPhoto.vue'
import pencil from 'bootstrap-icons/icons/pencil.svg'
import camera from 'bootstrap-icons/icons/camera.svg'
import speaker from 'bootstrap-icons/icons/speaker.svg'
import vinyl from 'bootstrap-icons/icons/vinyl.svg'
import headphones from 'bootstrap-icons/icons/headphones.svg'
import stereo from 'bootstrap-icons/icons/boombox.svg'

const session = useAuthStore()
const catalog = useLpStore()
const shares = useShareStore()
const responding = ref('')
const inviteError = ref('')
const statsError = ref('')
const catalogReady = computed(() => uid.value && catalog.catalogUid === uid.value)

async function refreshCatalog() {
  const id = uid.value
  statsError.value = ''
  try {
    await catalog.fetchAccessibleLps()
  } catch {
    if (uid.value === id) statsError.value = 'No se pudieron actualizar las estadísticas.'
  }
}

async function loadInvites() {
  const id = uid.value
  inviteError.value = ''
  try {
    await shares.fetchPendingInvites()
  } catch {
    if (uid.value === id) inviteError.value = 'No se pudieron consultar las invitaciones.'
  }
}

async function respond(inviteId, accept) {
  if (responding.value) return
  const id = uid.value
  responding.value = inviteId
  inviteError.value = ''
  try {
    if (accept) {
      await shares.acceptInvite(inviteId)
      if (uid.value === id) await refreshCatalog()
    } else await shares.rejectInvite(inviteId)
  } catch {
    if (uid.value === id) inviteError.value = 'No se pudo confirmar el cambio. Actualiza las invitaciones.'
  } finally {
    responding.value = ''
  }
}

const uid = computed(() => session.user?.uid)
const profile = computed(() => session.preferencesUid === uid.value ? session.profile : {})
const data = shallowRef(null)
const filter = ref('')
const failure = ref('')
const cleanupNotice = ref('')
let cleanupTimer
function retryCleanup() {
  if (!navigator.onLine || busy.value || refreshing.value) return
  const id = uid.value
  retryPhotoCleanup(id).then(remaining => {
    if (!remaining && uid.value === id) cleanupNotice.value = ''
  }).catch(() => {}) // Se conserva la cola para el próximo intento.
}
onMounted(() => {
  if (!syncEnabled) return
  window.addEventListener('online', retryCleanup)
  cleanupTimer = setInterval(retryCleanup, 15 * 60 * 1000)
})
onUnmounted(() => {
  window.removeEventListener('online', retryCleanup)
  clearInterval(cleanupTimer)
})
const refreshing = ref(false)
const needsRefresh = ref(false)
const dialog = ref()
const mode = ref('')
const draft = ref({})
const busy = ref(false)
const error = ref('')
const removing = ref(false)
const currentYear = new Date().getFullYear()
const types = ['Tornamesa', 'Cápsula / aguja', 'Preamplificador', 'Amplificador', 'Receptor', 'Ecualizador',
  'Altavoces', 'Reproductor de CD', 'Casetera', 'Auriculares', 'Bluetooth', 'Otro']
const icon = src => ({ maskImage: 'url(' + JSON.stringify(src) + ')' })
const deviceIcon = type => type === 'Tornamesa' ? vinyl : type === 'Altavoces' ? speaker :
  type === 'Auriculares' ? headphones : stereo

watch(uid, async id => {
  dialog.value?.close()
  data.value = null
  filter.value = failure.value = cleanupNotice.value = ''
  refreshing.value = needsRefresh.value = false
  if (!id) return
  statsError.value = ''
  loadInvites()
  if (!catalogReady.value || Date.now() - catalog.catalogLoadedAt >= CATALOG_TTL_MS) refreshCatalog()
  await refreshCollection()
}, { immediate: true })

async function refreshCollection() {
  const id = uid.value
  if (!id || refreshing.value || busy.value) return
  refreshing.value = true
  failure.value = ''
  try {
    const saved = await loadCollection(id)
    if (uid.value !== id) return
    data.value = saved
    if (!saved.rooms.some(room => room.id === filter.value)) filter.value = ''
    needsRefresh.value = false
  } catch (e) {
    const denied = ['permission-denied', 'unauthenticated'].includes(e.code)
    const cached = denied ? null : await cachedCollection(id).catch(() => null)
    if (uid.value !== id) return
    data.value = cached || null
    needsRefresh.value = true
    if (denied) {
      failure.value = 'No tienes acceso a esta colección. Comprueba tu sesión.'
      return
    }
    failure.value = e.cause === 'conflict' ? e.message : !syncEnabled
      ? 'No se pudo abrir la colección local. Revisa el almacenamiento del navegador.'
      : 'No se pudo sincronizar con Firestore.' + (cached ? ' Mostrando la copia local en modo de lectura.' : '')
  } finally {
    if (uid.value === id) refreshing.value = false
  }
}

const rooms = computed(() => data.value.rooms.map(room => ({
  ...room, items: data.value.devices.filter(d => d.roomId === room.id),
})))
const visible = computed(() => rooms.value.filter(room => !filter.value || filter.value === room.id))
const title = computed(() => {
  if (mode.value === 'cover') return 'Portada e historia'
  const action = removing.value ? 'Eliminar' : draft.value.id ? 'Editar' : 'Agregar'
  return action + (mode.value === 'room' ? ' espacio' : ' equipo')
})

function edit(kind, item) {
  if (refreshing.value || needsRefresh.value) return
  mode.value = kind
  removing.value = false
  error.value = ''
  if (kind === 'cover') {
    const { photo, year, history, position = 50 } = data.value
    draft.value = { photo, year, history, position }
  } else if (kind === 'room') {
    draft.value = { name: item?.name || '', id: item?.id, photos: [...(item?.photos || [])] }
  } else {
    draft.value = item ? { ...item } : { roomId: filter.value || rooms.value[0].id, type: types[0] }
  }
  dialog.value.showModal()
}

async function addRoomPhotos(event) {
  const files = Array.from(event.target.files)
  event.target.value = ''
  const target = draft.value
  busy.value = true
  error.value = ''
  const failed = []
  try {
    // Procesar de una en una evita decodificar varias fotos grandes al mismo tiempo.
    for (const file of files) {
      if (target !== draft.value) break
      try {
        target.photos.push(await preparePhoto(file, 'rooms'))
      } catch {
        failed.push(file.name)
      }
    }
    if (failed.length) error.value = 'No se pudieron abrir estos archivos · ' + failed.join(', ')
  } finally {
    busy.value = false
  }
}

async function choosePhoto(event) {
  const file = event.target.files[0]
  if (!file) return
  event.target.value = ''
  busy.value = true
  const target = draft.value
  error.value = ''
  try {
    target.photo = await preparePhoto(file, mode.value === 'cover' ? 'cover' : 'devices')
  } catch {
    error.value = 'No se pudo abrir la foto. Prueba con una imagen JPG, PNG o WebP de hasta 20 MB.'
  } finally {
    busy.value = false
  }
}

async function save() {
  if (busy.value || !data.value) return
  const id = uid.value
  const next = { ...data.value }
  const item = { ...draft.value }
  error.value = ''
  let selected = filter.value
  if (mode.value === 'cover') Object.assign(next, item)
  else {
    const room = mode.value === 'room'
    if (room) item.photos = [...item.photos]
    const key = room ? 'rooms' : 'devices'
    if (removing.value) {
      if (room && next.devices.some(d => d.roomId === item.id)) {
        error.value = 'Traslada los equipos a otro espacio antes de eliminar este.'
        return
      }
      next[key] = next[key].filter(d => d.id !== item.id)
      if (room && selected === item.id) selected = ''
    } else {
      if (room && (!item.name || next.rooms.some(r => r.id !== item.id &&
          r.name.toLowerCase() === item.name.toLowerCase()))) {
        error.value = 'Elige un nombre de espacio que no esté en uso.'
        return
      }
      if (!room && !item.brand && !item.model) {
        error.value = 'Indica la marca o el modelo del equipo.'
        return
      }
      if (!item.id) {
        item.id = crypto.randomUUID()
        next[key] = [...next[key], item]
      } else next[key] = next[key].map(d => d.id === item.id ? item : d)
      if (selected) selected = room ? item.id : item.roomId
    }
  }
  busy.value = true
  try {
    const { saved, cleanupFailed } = await saveCollection(id, next, data.value)
    if (uid.value !== id) return
    data.value = saved
    if (cleanupFailed) cleanupNotice.value = 'Cambios guardados. Se reintentará automáticamente la limpieza de los archivos anteriores.'
    filter.value = selected
    dialog.value.close()
  } catch (e) {
    if (uid.value !== id) return
    if (['cache', 'conflict'].includes(e.cause)) {
      needsRefresh.value = true
      failure.value = error.value = e.message
    } else {
      error.value = syncEnabled ? 'No se pudo guardar. Comprueba la conexión y el almacenamiento local e inténtalo de nuevo.' :
        'No se pudo guardar. Revisa el espacio disponible en el navegador.'
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="collection">
    <div v-if="syncEnabled || failure" class="sync">
      <span role="status">{{ refreshing ? 'Actualizando…' : needsRefresh ? 'Actualización pendiente' :
        collectionDemo ? 'Firebase local · Datos de prueba' : 'Sincronizado con Firebase' }}</span>
      <button :disabled="refreshing || busy" @click="refreshCollection">Actualizar</button>
    </div>
    <p v-if="cleanupNotice" role="status">{{ cleanupNotice }}</p>
    <p v-if="failure" role="alert">{{ failure }}</p>
    <section v-if="uid" class="overview">
        <div v-if="data" class="hero">
          <CollectionPhoto v-if="data.photo" class="panorama" :photo="data.photo"
            :style="{ objectPosition: '50% ' + data.position + '%' }" alt="Portada de mi colección" />
          <button :disabled="refreshing || needsRefresh" @click="edit('cover')"><i :style="icon(camera)" />Portada e historia</button>
          <div>
            <h1>{{ profile.collectionName || 'Mi colección' }}</h1>
            <p>{{ [[profile.firstName, profile.lastName].filter(Boolean).join(' '),
              [profile.city, profile.country].filter(Boolean).join(', '), data.year && 'Desde ' + data.year].filter(Boolean).join(' · ') }}</p>
          </div>
        </div>
        <h1 v-else>Mi colección</h1>
        <p v-if="statsError" role="alert">{{ statsError }} <button @click="refreshCatalog">Reintentar</button></p>
        <CollectionStats v-if="catalogReady" :key="uid" :records="catalog.catalog" :show-shared="session.preferences.showShared" />
        <p v-else-if="!statsError" role="status">Cargando estadísticas…</p>
    </section>
    <template v-if="data">
      <details v-if="data.history"><summary>Historia de la colección</summary><p>{{ data.history }}</p></details>
      <div :inert="refreshing || needsRefresh">
      <header>
        <h2>Espacios y equipos de reproducción</h2>
        <button :class="{ primary: !rooms.length }" @click="edit('room')">+ Agregar espacio</button>
        <button v-if="rooms.length" class="primary" @click="edit('device')">+ Agregar equipo</button>
      </header>
      <div v-if="!rooms.length" class="empty">
        <i :style="icon(stereo)" />
        <h3>¿Dónde escuchas tus discos?</h3>
        <p>Crea un espacio, como Sala o Estudio, y añade tus fotografías y equipos.</p>
      </div>
      <div v-if="rooms.length > 1" class="filters">
        <button :aria-pressed="!filter" @click="filter = ''">Todos ({{ data.devices.length }})</button>
        <button v-for="r in rooms" :key="r.id" :aria-pressed="filter === r.id" @click="filter = r.id">{{ r.name }} ({{ r.items.length }})</button>
      </div>
      <section v-for="r in visible" :key="r.id" class="space">
        <h3>{{ r.name }}
          <button :aria-label="'Editar espacio ' + r.name" title="Editar espacio" @click="edit('room', r)"><i :style="icon(pencil)" /></button>
          <button class="photos-action" @click="edit('room', r)" :aria-label="'Gestionar fotos de ' + r.name">
            <i :style="icon(camera)" />{{ r.photos?.length ? 'Fotos (' + r.photos.length + ')' : 'Añadir fotos' }}
          </button>
        </h3>
        <RoomGallery v-if="r.photos?.length" :photos="r.photos" :name="r.name" />
        <button v-if="!r.items.length" @click="edit('device', { roomId: r.id, type: types[0] })">+ Agregar equipo en {{ r.name }}</button>
        <div class="cards">
          <article v-for="d in r.items" :key="d.id">
            <CollectionPhoto v-if="d.photo" class="thumb" thumbnail :photo="d.photo" />
            <div v-else class="thumb"><i :style="icon(deviceIcon(d.type))" /></div>
            <div>
              <small>{{ d.type }}</small>
              <h4>{{ d.brand }} {{ d.model }}</h4>
              <small>{{ [d.year, d.condition].filter(Boolean).join(' · ') }}</small>
              <strong v-if="d.primary">Principal</strong>
            </div>
            <button :aria-label="'Editar equipo ' + (d.brand || d.model)" title="Editar equipo" @click="edit('device', d)"><i :style="icon(pencil)" /></button>
            <details v-if="d.specs || d.notes || d.acquired"><summary>Ver detalles</summary>
              <p v-if="d.acquired">Adquirido en {{ d.acquired }}</p><p v-if="d.specs">{{ d.specs }}</p><p v-if="d.notes">{{ d.notes }}</p>
            </details>
          </article>
        </div>
      </section>
      </div>
      <div class="backup"><CollectionBackup :key="uid" :uid="uid" :data="data" :disabled="refreshing || needsRefresh || busy"
        @saved="data = $event" @refresh="refreshCollection" /></div>
      <p v-if="syncEnabled" class="local">Las fotos nuevas son privadas. Pulsa Actualizar para ver los cambios de otros dispositivos.</p>
      <p v-else class="local">Las fotos, la historia y los equipos de cada espacio se guardan solo en este navegador.</p>
    </template>
    <section v-if="uid && (inviteError || shares.invites.length)" class="invitations">
      <h2>Invitaciones pendientes</h2>
      <p v-if="inviteError" role="alert">{{ inviteError }} <button @click="loadInvites">Actualizar</button></p>
      <div v-for="invite in shares.invites" :key="invite.id" class="invitation">
        <div>
          <h4>{{ invite.album || 'LP compartido' }}</h4>
          <small>{{ [invite.artist, invite.ownerEmail || invite.ownerUid].filter(Boolean).join(' · ') }}</small>
        </div>
        <button class="primary" :disabled="!!responding || shares.loading" @click="respond(invite.id, true)">Aceptar</button>
        <button :disabled="!!responding || shares.loading" @click="respond(invite.id, false)">Rechazar</button>
      </div>
    </section>
    <dialog ref="dialog" @keydown.stop @cancel.prevent="!busy && dialog.close()" aria-labelledby="editor-title" @close="mode = ''">
      <form v-if="mode" @submit.prevent="save">
        <h2 id="editor-title">{{ title }}</h2>
        <fieldset :disabled="busy">
          <p v-if="removing" class="wide">
            ¿Eliminar {{ draft.name || [draft.brand, draft.model].filter(Boolean).join(' ') }} de tu colección?
            <span v-if="syncEnabled">Se eliminará en todos tus dispositivos, junto con sus fotos asociadas.</span>
            <span v-else-if="draft.photos?.length">También se eliminarán las fotos de este espacio ({{ draft.photos.length }}).</span>
          </p>
          <template v-else-if="mode === 'room'">
            <label class="wide">Nombre del espacio
              <input v-model.trim="draft.name" required maxlength="60" placeholder="Sala, estudio, habitación…" />
            </label>
            <label class="wide">Fotos del espacio
              <input type="file" multiple accept="image/jpeg,image/png,image/webp" @change="addRoomPhotos" />
            </label>
            <small class="wide">Puedes seleccionar varias imágenes JPG, PNG o WebP de hasta 20 MB cada una.</small>
            <p v-if="busy" class="wide" role="status">Procesando…</p>
            <div v-if="draft.photos.length" class="wide thumbnails">
              <div v-for="(photo, index) in draft.photos" :key="index">
                <CollectionPhoto thumbnail :photo="photo" :alt="'Foto ' + (index + 1)" />
                <button type="button" :aria-label="'Quitar foto ' + (index + 1)" @click="draft.photos.splice(index, 1)">Quitar</button>
              </div>
            </div>
          </template>
          <template v-else>
            <template v-if="mode === 'device'">
              <label>Espacio<select v-model="draft.roomId" required><option v-for="r in rooms" :key="r.id" :value="r.id">{{ r.name }}</option></select></label>
              <label>Tipo<select v-model="draft.type"><option v-for="t in types" :key="t">{{ t }}</option></select></label>
              <label>Marca<input v-model.trim="draft.brand" maxlength="70" /></label>
              <label>Modelo<input v-model.trim="draft.model" maxlength="90" /></label>
              <label>Año de fabricación<input v-model="draft.year" type="number" min="1800" :max="currentYear" /></label>
              <label>Año de compra<input v-model="draft.acquired" type="number" :min="draft.year || 1800" :max="currentYear" /></label>
              <label>Estado<input v-model.trim="draft.condition" maxlength="50" /></label>
              <label class="check"><input v-model="draft.primary" type="checkbox" /> Equipo principal</label>
              <label class="wide">Especificaciones técnicas<textarea v-model.trim="draft.specs" maxlength="2000" /></label>
              <label class="wide">Notas<textarea v-model.trim="draft.notes" maxlength="2000" /></label>
            </template>
            <template v-else>
              <label class="wide">Año de inicio<input v-model="draft.year" type="number" min="1800" :max="currentYear" /></label>
              <label class="wide">Historia de la colección<textarea v-model.trim="draft.history" rows="3" maxlength="3000" /></label>
            </template>
            <label class="wide">{{ mode === 'cover' ? 'Fotografía panorámica' : 'Foto del equipo' }}
              <input type="file" accept="image/jpeg,image/png,image/webp" @change="choosePhoto" />
            </label>
            <template v-if="draft.photo">
              <CollectionPhoto class="wide preview" :class="{ banner: mode === 'cover' }" :photo="draft.photo"
                :style="{ objectPosition: '50% ' + (draft.position ?? 50) + '%' }" />
              <label v-if="mode === 'cover'" class="wide">Encuadre vertical<input v-model.number="draft.position" type="range" min="0" max="100" /></label>
              <button type="button" class="wide" @click="draft.photo = null">Quitar foto</button>
            </template>
          </template>
        </fieldset>
        <p v-if="error" role="alert">{{ error }}</p>
        <footer>
          <button v-if="draft.id && !removing" type="button" class="danger" :disabled="busy" @click="removing = true; error = ''">Eliminar</button>
          <button type="button" :disabled="busy" @click="dialog.close()">Cancelar</button>
          <button :class="removing ? 'danger' : 'primary'" :disabled="busy || needsRefresh">{{ busy ? 'Procesando…' : removing ? 'Confirmar eliminación' : 'Guardar' }}</button>
        </footer>
      </form>
    </dialog>
  </main>
</template>

<style scoped>
.collection {
  --accent: var(--brass, #0369a1);
  --line: var(--panel-border, #dce4ed);
  --card: var(--panel-bg, white);
  --quiet: var(--muted, #52647b);
  max-width: 1080px;
  padding: var(--heading-space) 1.25rem 4rem;
  margin: auto;
  color: var(--paper, #0f172a);
  overflow-wrap: anywhere;
}
.backup { margin-top: 1.5rem; }
.sync { display: flex; align-items: center; justify-content: space-between; gap: .6rem; margin-bottom: .6rem; font-size: .88rem; color: var(--quiet); }
.sync button { padding-block: .3rem; }
h1,h2,h3,h4,p { margin: 0; line-height: 1.3; }
h1 { font-size: clamp(2rem, 4vw, 3rem); letter-spacing: -.04em; }
h2 { font-size: 1.4rem; letter-spacing: -.025em; margin-right: auto; }
button, input, textarea, select {
  border-radius: 10px;
  font: inherit;
  color: inherit;
  padding: .55rem .85rem;
  background: var(--input-bg, white);
  border: 1px solid var(--input-border, #cbd5e1);
  max-width: 100%;
  min-width: 0;
}
button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: .45rem;
  cursor: pointer;
  color: var(--accent);
  background: var(--card);
  border-color: var(--line);
  font-size: .9rem;
  font-weight: 600;
}
button.primary, button[aria-pressed=true] { background: var(--action-bg, #0369a1); border-color: transparent; color: white; }
button:hover { box-shadow: inset 0 0 0 1px currentColor; }
button:disabled { opacity: .6; cursor: wait; }
i { display: block; width: 1.15rem; aspect-ratio: 1; mask: center / contain no-repeat; background: currentColor; }
.overview,article,.empty { background: var(--card); border: 1px solid var(--line); border-radius: 18px; overflow: hidden; }
.hero {
  position: relative;
  isolation: isolate;
  background: radial-gradient(circle at 77% 55%, ivory 0 6px, #c32634 7px 64px, #1d2636 65px 70px, transparent 71px),
    repeating-radial-gradient(circle at 77% 55%, #2d3a4a 0 2px,#121c29 3px 7px,#202c39 8px 9px),
    #17283a;
  color: white;
  min-height: clamp(225px, 23vw, 290px);
  padding: clamp(1rem,3vw,2rem);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 2rem;
}
.panorama,.hero:after { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: -2; }
.hero:after { content: ''; z-index: -1; background: linear-gradient(15deg,#040e20f7,#08132599 33%,transparent 73%); }
.hero button { align-self: flex-end; color: white; background: #091428b8; border-color: #ffffff69; }
.hero p { margin-top: .35rem; text-shadow: 0 1px 4px #000; }
.overview > p,.overview > h1 { padding: 1rem; }
.invitations { padding: 1.2rem; background: var(--card); border: 1px solid var(--line); border-radius: 16px; margin-top: 1rem; }
.invitation { display: flex; align-items: center; flex-wrap: wrap; gap: .6rem; padding-top: 1rem; }
.invitation > div { flex: 1 1 220px; }
small,.local,.empty p { color: var(--quiet); font-size: .88rem; }
header,.filters,h3,footer,.check { display: flex; align-items: center; gap: .6rem; flex-wrap: wrap; }
header,.local { margin: 1.75rem 0 1rem; }
.filters button { border-radius: 2rem; padding: .35rem 1rem; }
.photos-action { margin-left: auto; border-color: var(--line); background: var(--card); padding-inline: .8rem; }
.thumbnails { display: grid; grid-template-columns: repeat(auto-fill,minmax(116px,1fr)); gap: .7rem; max-height: 36dvh; overflow: auto; }
.thumbnails img { width: 100%; height: 100px; display: block; object-fit: cover; border-radius: 10px; }
.thumbnails button { width: 100%; padding: .35rem; margin-top: .25rem; }
.space { margin-top: 1.2rem; }
h3 { margin-bottom: .55rem; }
h3 button,article button { padding: .55rem; background: transparent; border-color: transparent; }
h3 i, article button i { width: 1rem; }
.empty { padding: 2rem 1rem; text-align: center; border-style: dashed; }
.empty h3 { justify-content: center; }
.empty i { width: 3rem; margin: 0 auto 1rem; color: var(--accent); }
.cards { display: grid; grid-template-columns: repeat(auto-fill,minmax(min(100%,305px),1fr)); gap: .8rem; }
article { display: grid; grid-template-columns: 4.6rem minmax(0,1fr) auto; align-items: center; gap: .85rem; padding: 1rem; border-radius: 14px; }
article button { align-self: start; }
.thumb { display: grid; place-items: center; color: var(--accent); background: var(--tint,#eff6ff); width: 100%; aspect-ratio: 1; border-radius: 12px; object-fit: cover; }
.thumb i { width: 2.2rem; }
strong { display: block; font-size: .8rem; color: var(--accent); }
details { grid-column: 1/-1; margin-top: .8rem; }
article details { margin-top: 0; border-top: 1px solid var(--line); padding-top: .6rem; font-size: .9rem; }
summary { cursor: pointer; color: var(--accent); font-weight: 600; }
details p { white-space: pre-wrap; line-height: 1.55; margin-top: .5rem; }
dialog { color: inherit; background: var(--card); width: min(530px,94vw); max-height: 90dvh; border: 1px solid var(--line); border-radius: 18px; padding: 1.35rem; }
dialog::backdrop { background: #030d208c; }
fieldset { border: 0; padding: 0; margin: 1rem 0; min-width: 0; display: grid; gap: .8rem; grid-template-columns: repeat(2,minmax(0,1fr)); }
label { font-size: .9rem; font-weight: 600; }
label:not(.check) { display: grid; gap: .3rem; }
input,textarea,select { font-weight: 400; width: 100%; }
input[type=checkbox] { width: auto; }
.wide { grid-column: 1/-1; }
.preview { width: 100%; height: 140px; object-fit: contain; border-radius: 8px; }
.banner { aspect-ratio: 3.6; height: auto; object-fit: cover; }
footer { justify-content: flex-end; }
.danger,[role=alert] { color: var(--danger,#b91c1c); }
footer button:first-child.danger { margin-right: auto; }
@media(max-width: 680px) {
  .invitation > div { flex-basis: 100%; }
  .invitation button { flex: 1; }
  .collection { padding-inline: .8rem; }
  header h2 { flex-basis: 100%; }
  header button { flex: 1; padding-inline: .4rem; font-size: .85rem; }
  .hero:after { background: linear-gradient(0deg,#040e20ed,transparent); }
  dialog { padding: 1rem; }
  footer button { padding: .55rem; }
}
</style>
