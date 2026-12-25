<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useRouter } from 'vue-router'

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
  router.replace('/')
}

const handleNavClick = () => {
  if (isMobile.value) mobileMenuOpen.value = false
}
</script>

<template>
  <div class="shell">
    <nav class="topnav" v-if="authStore.user">
      <router-link to="/" class="brand">DiscoLP</router-link>
      <button class="menu-toggle" type="button" @click="toggleMenu" v-if="isMobile">
        ☰
      </button>
      <div class="links" :class="{ open: mobileMenuOpen, mobile: isMobile }" @click="handleNavClick">
        <router-link to="/">Estantería 3D</router-link>
        <router-link to="/bluetooth" exact-active-class="active">Laboratorio Bluetooth</router-link>
        <router-link to="/gestion" exact-active-class="active">Dashboard</router-link>
        <router-link to="/lps" exact-active-class="active">LPs disponibles</router-link>
        <router-link to="/lp/nuevo" exact-active-class="active">Agregar LP</router-link>
        <router-link to="/buscar" exact-active-class="active">Búsqueda semántica</router-link>
        <span class="user" v-if="authStore.user">{{ authStore.user.email }}</span>
        <button class="ghost" type="button" v-if="authStore.user" @click="logout">Salir</button>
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
.brand {
  font-weight: 800;
  color: var(--paper, #0f172a);
}
.links {
  display: flex;
  gap: 0.85rem;
  flex-wrap: wrap;
}
:global([data-theme="dark"] .topnav .ghost) {
  background: transparent;
  border: 1px solid var(--blue-border);
  border-radius: 8px;
  color: var(--brass);
  cursor: pointer;
  padding: .35rem .6rem;
}
.links.mobile {
  display: none;
}
.links.mobile.open {
  display: grid;
  grid-template-columns: 1fr;
  width: 100%;
  padding: 0.5rem 0;
}
.menu-toggle {
  border: 1px solid var(--panel-border, #e5e7eb);
  background: var(--panel-bg, #fff);
  border-radius: 8px;
  padding: 0.4rem 0.6rem;
  cursor: pointer;
}
.links a {
  color: var(--paper, #0f172a);
  padding: 0.35rem 0.6rem;
  border-radius: 8px;
  font-weight: 600;
}
.links a.active {
  background: var(--action-bg, #0ea5e9);
  color: #fff;
}
@media (max-width: 768px) {
  .topnav {
    justify-content: space-between;
    flex-wrap: wrap;
  }
  .links {
    display: none;
  }
  .links.mobile.open {
    display: grid;
  }
}
</style>
