<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { setAccountTheme, useTheme } from '@/composables/useTheme'
import { useAuthStore } from '@/stores/auth'
import { useRouter } from 'vue-router'

import house from 'bootstrap-icons/icons/house-door.svg'
import records from 'bootstrap-icons/icons/vinyl.svg'
import shelf from 'bootstrap-icons/icons/bookshelf.svg'
import add from 'bootstrap-icons/icons/plus-circle.svg'
import bluetooth from 'bootstrap-icons/icons/bluetooth.svg'
import search from 'bootstrap-icons/icons/search.svg'
import PreferencesDialog from '@/components/PreferencesDialog.vue'
import sliders from 'bootstrap-icons/icons/sliders.svg'
import SecurityDialog from '@/components/SecurityDialog.vue'
import shield from 'bootstrap-icons/icons/shield-lock.svg'
import ProfileDialog from '@/components/ProfileDialog.vue'
import person from 'bootstrap-icons/icons/person-circle.svg'
import gear from 'bootstrap-icons/icons/gear.svg'
import sun from 'bootstrap-icons/icons/sun.svg'
import moon from 'bootstrap-icons/icons/moon-stars.svg'
import automatic from 'bootstrap-icons/icons/circle-half.svg'
import exit from 'bootstrap-icons/icons/box-arrow-right.svg'

const links = [
  { to: '/mi-coleccion', label: 'Mi colección', icon: house },
  { to: '/lps', label: 'LPs disponibles', icon: records },
  { to: '/estanteria', label: 'Estantería 3D', icon: shelf },
  { to: '/lp/nuevo', label: 'Agregar LP', icon: add },
  { to: '/bluetooth', label: 'Laboratorio Bluetooth', icon: bluetooth },
  { to: '/buscar', label: 'Búsqueda semántica', icon: search },
]

// Los SVG incrustados por Vite pueden contener comillas simples.
const iconStyle = src => ({ '--icon': `url(${JSON.stringify(src)})` })

const { preference, setTheme } = useTheme()
const modes = [
  { value: 'light', label: 'Claro', icon: sun },
  { value: 'dark', label: 'Oscuro', icon: moon },
  { value: 'system', label: 'Automático', icon: automatic },
]
const settings = ref(null)
const settingsButton = ref(null)
const settingsOpen = ref(false)
const activeDialog = ref(null)
const signingOut = ref(false)
const logoutError = ref('')

function toggleSettings() {
  mobileMenuOpen.value = false
  settingsOpen.value = !settingsOpen.value
}

function dismissOutside(event) {
  if (!settings.value?.contains(event.target)) settingsOpen.value = false
}

function closeSettings() {
  settingsOpen.value = false
  settingsButton.value?.focus()
}

const mobileMenuOpen = ref(false)
const isMobile = ref(false)
const authStore = useAuthStore()
const router = useRouter()

const savingTheme = ref(false)
const themeError = ref('')
async function chooseTheme(mode) {
  const uid = authStore.user?.uid
  if (!uid) return setTheme(mode)
  savingTheme.value = true
  themeError.value = ''
  try {
    await authStore.loadPreferences()
    if (authStore.user?.uid !== uid) return
    setAccountTheme(mode)
    await authStore.savePreferences(uid, { theme: mode })
  } catch {
    if (authStore.user?.uid === uid) {
      setAccountTheme(authStore.preferences.theme)
      themeError.value = 'No se pudo guardar la apariencia.'
    }
  } finally {
    savingTheme.value = false
  }
}

const handleResize = () => {
  isMobile.value = window.innerWidth <= 768
  if (!isMobile.value) mobileMenuOpen.value = false
}

onMounted(() => {
  handleResize()
  window.addEventListener('resize', handleResize)
  document.addEventListener('pointerdown', dismissOutside)
  document.addEventListener('focusin', dismissOutside)
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  document.removeEventListener('pointerdown', dismissOutside)
  document.removeEventListener('focusin', dismissOutside)
})

const toggleMenu = () => {
  settingsOpen.value = false
  if (isMobile.value) mobileMenuOpen.value = !mobileMenuOpen.value
}

const logout = async () => {
  if (signingOut.value) return
  signingOut.value = true
  logoutError.value = ''
  try {
    await authStore.logout()
    settingsOpen.value = false
    await router.replace({ name: 'login' })
  } catch {
    logoutError.value = 'No se pudo cerrar la sesión. Inténtalo de nuevo.'
  } finally {
    signingOut.value = false
  }
}

const handleNavClick = () => {
  if (isMobile.value) mobileMenuOpen.value = false
}
</script>

<template>
  <div class="shell">
    <nav class="topnav" aria-label="Principal" v-if="authStore.user || $route.name === 'bluetooth'">
      <router-link to="/estanteria" class="brand" @click="handleNavClick">
        <img src="/discolp.svg" alt="DiscoLP" width="84" height="52" />
      </router-link>
      <router-link v-if="!authStore.user" class="sign-in" to="/login">Iniciar sesión</router-link>
      <button class="menu-toggle" type="button" aria-label="Menú principal" :aria-expanded="mobileMenuOpen" aria-controls="main-links" @click="toggleMenu" v-if="authStore.user && isMobile">
        ☰
      </button>
      <div v-if="authStore.user" id="main-links" class="links" :class="{ open: mobileMenuOpen }" @click="handleNavClick">
        <router-link v-for="link in links" :key="link.to" :to="link.to" class="access"
          exact-active-class="active" :aria-label="link.label">
          <span class="symbol" aria-hidden="true" :style="iconStyle(link.icon)"></span>
          <span class="caption">{{ link.label }}</span>
        </router-link>
      </div>
      <div ref="settings" class="settings" @keydown.esc.stop.prevent="closeSettings">
        <button ref="settingsButton" type="button" class="access settings-button"
          aria-label="Configuración" aria-controls="settings-panel" :aria-expanded="settingsOpen"
          @click="toggleSettings">
          <span class="symbol" aria-hidden="true" :style="iconStyle(gear)"></span>
          <span v-if="!settingsOpen" class="caption">Configuración</span>
        </button>
        <section v-show="settingsOpen" id="settings-panel" aria-label="Configuración">
          <h2>Configuración</h2>
          <button v-if="authStore.user" type="button" class="settings-link profile-link" aria-haspopup="dialog"
            @click="closeSettings(); activeDialog = 'profile'">
            <span class="symbol" aria-hidden="true" :style="iconStyle(person)"></span>
            Mi perfil
          </button>
          <button v-if="authStore.user" type="button" class="settings-link security-link" aria-haspopup="dialog"
            @click="closeSettings(); activeDialog = 'security'">
            <span class="symbol" aria-hidden="true" :style="iconStyle(shield)"></span>
            Seguridad
          </button>
          <button v-if="authStore.user" type="button" class="settings-link preferences-link" aria-haspopup="dialog"
            :disabled="savingTheme" @click="closeSettings(); activeDialog = 'preferences'">
            <span class="symbol" aria-hidden="true" :style="iconStyle(sliders)"></span>
            Preferencias
          </button>
          <div class="appearance" role="group" aria-labelledby="appearance-title">
            <span id="appearance-title">Apariencia</span>
            <div class="modes">
              <label v-for="mode in modes" :key="mode.value">
                <input type="radio" name="appearance" :value="mode.value" :aria-label="mode.label"
                  :checked="preference === mode.value" :disabled="savingTheme" @change="chooseTheme(mode.value)" />
                <span class="choice">
                  <span class="symbol" aria-hidden="true" :style="iconStyle(mode.icon)"></span>
                  <span class="mode-tip" aria-hidden="true">{{ mode.label }}</span>
                </span>
              </label>
            </div>
          </div>
          <p v-if="themeError" role="alert">{{ themeError }}</p>
          <div v-if="authStore.user" class="session-actions">
            <button class="logout" type="button" :disabled="signingOut" @click="logout">
              <span class="symbol" aria-hidden="true" :style="iconStyle(exit)"></span>
              {{ signingOut ? 'Cerrando sesión…' : 'Cerrar sesión' }}
            </button>
            <p v-if="logoutError" role="alert">{{ logoutError }}</p>
          </div>
        </section>
      </div>
    </nav>
    <ProfileDialog v-if="authStore.user && activeDialog === 'profile'" :key="authStore.user.uid"
      :user="authStore.user" @close="activeDialog = null" />
    <SecurityDialog v-if="authStore.user && activeDialog === 'security'" :key="authStore.user.uid"
      :user="authStore.user" @close="activeDialog = null" />
    <PreferencesDialog v-if="authStore.user && activeDialog === 'preferences'" :key="authStore.user.uid"
      :uid="authStore.user.uid" @close="activeDialog = null" />
    <slot><router-view :key="$route.path" /></slot>
  </div>
</template>

<style scoped>
.shell {
  min-height: 100vh;
}
.topnav {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.75rem 1.25rem;
  background: var(--nav-bg, rgba(255, 255, 255, 0.9));
  border-bottom: 1px solid var(--panel-border, #e5e7eb);
  backdrop-filter: blur(8px);
}
.sign-in {
  margin-left: auto;
  color: var(--brass, #0369a1);
  font-weight: 600;
}
.brand {
  flex: none;
}
.brand img {
  display: block;
}
.links {
  display: flex;
  flex: 1;
  align-items: center;
  gap: .5rem;
}
.access, .menu-toggle {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--paper, #0f172a);
  cursor: pointer;
  font: inherit;
  text-decoration: none;
}
.symbol {
  width: 22px;
  height: 22px;
  background: currentColor;
  -webkit-mask: var(--icon) center / contain no-repeat;
  mask: var(--icon) center / contain no-repeat;
}
.settings {
  position: relative;
}
.settings-button[aria-expanded="true"] {
  color: var(--brass, #0369a1);
  background: var(--tint, #f0f9ff);
}
#settings-panel {
  position: absolute;
  right: 0;
  top: calc(100% + 1.35rem);
  width: min(324px, 100vw - 2.5rem);
  max-height: calc(100dvh - 6rem);
  overflow-y: auto;
  padding: 1rem;
  border: 1px solid var(--panel-border, #e2e8f0);
  border-radius: 16px;
  color: var(--paper, #0f172a);
  background: var(--panel-bg, white);
  box-shadow: 0 12px 36px #0f172a29;
}
.settings h2 {
  margin: 0 0 .75rem;
  font-size: 1.12rem;
  font-weight: 700;
  line-height: 1.4;
}
.appearance {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .4rem;
  padding-left: .65rem;
  font-size: .93rem;
  font-weight: 600;
}
.modes {
  display: flex;
  padding: 3px;
  border-radius: 12px;
  background: var(--subtle-bg, #f1f5f9);
}
.modes label { position: relative; cursor: pointer; }
.modes input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.choice {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 9px;
  color: var(--muted, #526479);
}
.choice .symbol { width: 19px; height: 19px; }
.choice:hover { color: var(--brass, #0369a1); }
.modes input:checked + .choice {
  background: var(--action-bg, #0369a1);
  color: white;
}
.mode-tip {
  display: none;
  position: absolute;
  bottom: calc(100% + .35rem);
  right: 0;
  padding: .25rem .55rem;
  border-radius: 6px;
  font-size: .8rem;
  color: var(--page-bg, white);
  background: var(--paper, #0f172a);
  pointer-events: none;
}
.modes input:focus-visible + .choice .mode-tip { display: block; }
@media (hover: hover) {
  .choice:hover .mode-tip { display: block; }
}
.session-actions {
  border-top: 1px solid var(--panel-border, #e2e8f0);
  margin-top: 1rem;
  padding-top: .55rem;
  color: var(--danger, #b91c1c);
}
.settings-link, .logout {
  display: flex;
  align-items: center;
  gap: .65rem;
  width: 100%;
  padding: .55rem .65rem;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font: inherit;
  font-size: .93rem;
  font-weight: 600;
}
.settings-link {
  color: var(--brass, #0369a1);
  margin-bottom: .75rem;
  background: var(--tint, #f0f9ff);
}
.settings-link + .settings-link { margin-top: -.4rem; }
.settings-link:hover { box-shadow: inset 0 0 0 1px currentColor; }
.session-actions p { margin: .25rem; font-size: .85rem; }
.access:hover, .menu-toggle {
  background: var(--tint, #f0f9ff);
}
.logout:hover {
  background: var(--danger-bg, #fff5f5);
}
.access.active {
  background: var(--action-bg, #0369a1);
  color: white;
}
.settings-link:focus-visible, .modes input:focus-visible + .choice, .logout:focus-visible, .access:focus-visible {
  outline: 2px solid var(--brass, #0369a1);
  outline-offset: 2px;
}
@media (min-width: 769px) {
  .caption {
    position: absolute;
    top: calc(100% + 8px);
    left: 50%;
    transform: translateX(-50%);
    visibility: hidden;
    pointer-events: none;
    white-space: nowrap;
    background: var(--paper, #0f172a);
    color: var(--page-bg, white);
    padding: .4rem .7rem;
    border-radius: 7px;
    font-size: .875rem;
    font-weight: 600;
    box-shadow: 0 4px 12px #0f172a26;
  }
  .settings-button .caption {
    left: auto;
    right: 0;
    transform: none;
  }
  .access:hover .caption, .access:focus-visible .caption {
    visibility: visible;
  }
}
@media (max-width: 768px) {
  .topnav {
    justify-content: space-between;
    flex-wrap: wrap;
  }
  .settings-button .caption { display: none; }
  .menu-toggle { margin-left: auto; }
  .links {
    order: 1;
    display: none;
  }
  .links.open {
    display: grid;
    flex-basis: 100%;
    gap: .25rem;
  }
  .links .access {
    width: 100%;
    justify-content: flex-start;
    gap: .85rem;
    padding: 0 .75rem;
  }
}
</style>
