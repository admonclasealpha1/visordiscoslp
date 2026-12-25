<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
const router = useRouter()

const email = ref('')
const password = ref('')
const mode = ref('login')
const error = ref('')
const loading = ref(false)

const handleSubmit = async () => {
  error.value = ''
  loading.value = true
  try {
    if (mode.value === 'login') {
      await authStore.signIn(email.value, password.value)
    } else {
      await authStore.signUp(email.value, password.value)
    }
    router.push({ name: 'dashboard' })
  } catch (err) {
    error.value = err.message || 'No se pudo autenticar.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <main class="login">
    <div class="panel">
      <h1>DiscoLP</h1>
      <p class="muted">Inicia sesión para gestionar tu colección.</p>
      <form @submit.prevent="handleSubmit">
        <label>
          <span>Email</span>
          <input v-model="email" type="email" required />
        </label>
        <label>
          <span>Contraseña</span>
          <input v-model="password" type="password" required minlength="6" />
        </label>
        <button type="submit" :disabled="loading">{{ loading ? 'Cargando...' : 'Ingresar' }}</button>
        <p v-if="error" class="alert error">{{ error }}</p>
      </form>
      <router-link to="/">Volver a la estantería 3D</router-link>
    </div>
  </main>
</template>

<style scoped>
.login {
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: var(--page-bg, #f5f7fb);
  padding: 1rem;
}
.panel {
  background: var(--panel-bg, #fff);
  border: 1px solid var(--panel-border, #e5e7eb);
  border-radius: 14px;
  padding: 1.5rem;
  width: 100%;
  max-width: 420px;
  box-shadow: 0 10px 35px rgba(15, 23, 42, 0.1);
}
.muted {
  color: var(--muted, #6b7280);
  margin: 0 0 1rem;
}
form {
  display: grid;
  gap: 0.75rem;
}
label {
  display: grid;
  gap: 0.35rem;
}
input {
  border: 1px solid var(--input-border, #d1d5db);
  border-radius: 10px;
  padding: 0.65rem 0.75rem;
  font-size: 1rem;
}
button {
  border: 1px solid #0ea5e9;
  background: var(--action-bg, #0ea5e9);
  color: #fff;
  border-radius: 10px;
  padding: 0.65rem 1rem;
  font-weight: 600;
  cursor: pointer;
}
.ghost {
  background: transparent;
  color: var(--brass, #0ea5e9);
  border: 1px solid var(--blue-border, #cfeefd);
}
.alert.error {
  background: var(--danger-bg, #fef2f2);
  border: 1px solid var(--danger-border, #fecdd3);
  color: var(--danger, #b91c1c);
  padding: 0.65rem;
  border-radius: 10px;
}
</style>
