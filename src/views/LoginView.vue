<script setup>
import { nextTick, ref } from 'vue'
import { passwordError, requestPasswordReset } from '@/services/passwords'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useTheme } from '@/composables/useTheme'

const { theme, toggleTheme } = useTheme()
const authStore = useAuthStore()
const router = useRouter()

const email = ref('')
const password = ref('')
const error = ref('')
const loading = ref(false)

const recovering = ref(false)
const sent = ref(false)
const emailInput = ref(null)

async function switchMode() {
  if (loading.value) return
  error.value = ''
  password.value = ''
  sent.value = false
  recovering.value = !recovering.value
  await nextTick()
  emailInput.value?.focus()
}

const handleSubmit = async () => {
  if (loading.value || sent.value) return
  error.value = ''
  loading.value = true
  try {
    if (recovering.value) {
      await requestPasswordReset(email.value)
      sent.value = true
      return
    }
    await authStore.signIn(email.value, password.value)
    await router.replace('/')
  } catch (err) {
    error.value = recovering.value ? passwordError(err.code) : 'No se pudo iniciar sesión. Revisa el correo y la contraseña.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <main class="login">
    <div class="panel">
      <button class="theme" type="button" @click="toggleTheme">
        {{ theme === 'light' ? 'Modo oscuro' : 'Modo claro' }}
      </button>
      <h1><img src="/discolp.svg" alt="DiscoLP" width="230" height="142" /></h1>
      <h2 v-if="recovering">Recuperar contraseña</h2>
      <p v-if="sent" class="muted" role="status">
        Si existe una cuenta con ese correo, recibirás un enlace para cambiar tu contraseña.
        Revisa también la carpeta de correo no deseado.
      </p>
      <p v-else-if="recovering" class="muted">Escribe el correo con el que inicias sesión para recibir un enlace de recuperación.</p>
      <p v-else class="muted">Inicia sesión para explorar y gestionar tu colección.</p>
      <form v-if="!sent" @submit.prevent="handleSubmit">
        <label>
          <span>Correo electrónico</span>
          <input ref="emailInput" :disabled="loading" v-model.trim="email" autocomplete="username" type="email" required />
        </label>
        <label v-if="!recovering">
          <span>Contraseña</span>
          <input v-model="password" autocomplete="current-password" type="password" required minlength="6" />
        </label>
        <button type="submit" :disabled="loading">
          <template v-if="recovering">{{ loading ? 'Enviando…' : 'Enviar enlace de recuperación' }}</template>
          <template v-else>{{ loading ? 'Entrando…' : 'Entrar a DiscoLP' }}</template>
        </button>
        <p role="alert" v-if="error" class="alert error">{{ error }}</p>
      </form>
      <button class="switch-mode" type="button" :disabled="loading" @click="switchMode">
        {{ recovering ? 'Volver al inicio de sesión' : '¿Olvidaste tu contraseña?' }}
      </button>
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
h2 { text-align: center; font-size: 1.25rem; margin: .6rem 0; }
.switch-mode {
  display: block;
  margin: .5rem auto 0;
  padding: .5rem;
  border: 0;
  background: transparent;
  color: var(--brass, #0369a1);
  font-size: .92rem;
}
.switch-mode:hover { text-decoration: underline; }
button:disabled { opacity: .6; cursor: default; }
h1 { margin: 0 0 1rem; }
h1 img { display: block; margin: auto; max-width: 100%; height: auto; }
.muted {
  text-align: center;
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
  min-width: 0;
  width: 100%;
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
.theme {
  display: block;
  margin: 0 0 .5rem auto;
  padding: .35rem .65rem;
  font-size: .85rem;
  background: transparent;
  color: var(--brass, #0369a1);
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
