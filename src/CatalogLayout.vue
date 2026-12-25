<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useRouter } from 'vue-router'

import dashboard from 'bootstrap-icons/icons/speedometer2.svg'
import records from 'bootstrap-icons/icons/vinyl.svg'
import shelf from 'bootstrap-icons/icons/bookshelf.svg'
import add from 'bootstrap-icons/icons/plus-circle.svg'
import bluetooth from 'bootstrap-icons/icons/bluetooth.svg'
import search from 'bootstrap-icons/icons/search.svg'
import exit from 'bootstrap-icons/icons/box-arrow-right.svg'

const links = [
  { to: '/gestion', label: 'Dashboard', icon: dashboard },
  { to: '/lps', label: 'LPs disponibles', icon: records },
  { to: '/estanteria', label: 'Estantería 3D', icon: shelf },
  { to: '/lp/nuevo', label: 'Agregar LP', icon: add },
  { to: '/bluetooth', label: 'Laboratorio Bluetooth', icon: bluetooth },
  { to: '/buscar', label: 'Búsqueda semántica', icon: search },
]

// Los SVG incrustados por Vite pueden contener comillas simples.
const iconStyle = src => ({ '--icon': `url(${JSON.stringify(src)})` })

const mobileMenuOpen = ref(false)
const isMobile = ref(false)
const authStore = useAuthStore()
const router = useRouter()

const handleResize = () => {
  isMobile.value = window.innerWidth <= 768
  if (!isMobile.value) mobileMenuOpen.value = false
}

onMounted(() => {
  handleResize()
  window.addEventListener('resize', handleResize)
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
})

const toggleMenu = () => {
  if (isMobile.value) mobileMenuOpen.value = !mobileMenuOpen.value
}

const logout = async () => {
  await authStore.logout()
  router.replace({ name: 'login' })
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
        <button class="access logout" type="button" aria-label="Salir" @click="logout">
          <span class="symbol" aria-hidden="true" :style="iconStyle(exit)"></span>
          <span class="caption">Salir</span>
        </button>
      </div>
    </nav>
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
.logout {
  margin-left: auto;
  color: var(--danger, #b91c1c);
}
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
.access:focus-visible {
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
  .logout .caption {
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
  .links {
    display: none;
  }
  .links.open {
    display: grid;
    flex-basis: 100%;
    gap: .25rem;
  }
  .access {
    width: 100%;
    justify-content: flex-start;
    gap: .85rem;
    padding: 0 .75rem;
  }
}
</style>
