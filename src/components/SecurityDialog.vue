<script setup>
import { onMounted, ref } from 'vue'
import eye from 'bootstrap-icons/icons/eye.svg'
import eyeSlash from 'bootstrap-icons/icons/eye-slash.svg'
import { changePassword, passwordError } from '@/services/passwords'

const props = defineProps({ user: { type: Object, required: true } })
const emit = defineEmits(['close'])
const dialog = ref(null)
const saving = ref(false)
const success = ref(false)
const error = ref('')
const visible = ref({})
const fields = [
  { name: 'current', label: 'Contraseña actual' },
  { name: 'next', label: 'Nueva contraseña' },
  { name: 'confirmation', label: 'Confirmar nueva contraseña' },
]

function close() {
  if (!saving.value) dialog.value.close()
}

async function submit(event) {
  if (saving.value) return
  const form = event.currentTarget
  const values = new FormData(form)
  const current = values.get('current')
  const next = values.get('next')
  if (next !== values.get('confirmation')) {
    error.value = 'Las contraseñas nuevas no coinciden.'
    form.elements.confirmation.focus()
    return
  }
  if (current === next) {
    error.value = 'Elige una contraseña diferente de la actual.'
    form.elements.next.focus()
    return
  }
  error.value = ''
  visible.value = {}
  saving.value = true
  try {
    await changePassword(props.user.uid, current, next)
    form.reset()
    success.value = true
  } catch (err) {
    error.value = passwordError(err.code)
  } finally {
    saving.value = false
  }
}

onMounted(() => dialog.value.showModal())
</script>

<template>
  <dialog ref="dialog" aria-labelledby="security-title" @keydown.stop @cancel.prevent="close" @close="emit('close')">
    <header>
      <h2 id="security-title" tabindex="-1" autofocus>Seguridad</h2>
      <button type="button" class="close" aria-label="Cerrar seguridad" :disabled="saving" @click="close">×</button>
    </header>
    <template v-if="success">
      <p role="status">Tu contraseña se actualizó correctamente.</p>
      <footer><button class="primary" type="button" @click="close">Listo</button></footer>
    </template>
    <form v-else @submit.prevent="submit" @input="error = ''">
      <p>Para cambiar tu contraseña, confirma la actual.</p>
      <input type="hidden" autocomplete="username" :value="user.email" />
      <div v-for="field in fields" :key="field.name" class="field">
        <label :for="'password-' + field.name">{{ field.label }}</label>
        <div class="control">
          <input :id="'password-' + field.name" :name="field.name"
            :type="visible[field.name] ? 'text' : 'password'" required :disabled="saving"
            :autocomplete="field.name === 'current' ? 'current-password' : 'new-password'"
            :minlength="field.name === 'current' ? undefined : 6"
            :aria-describedby="field.name === 'next' ? 'password-hint' : undefined" />
          <button type="button" class="show" :disabled="saving"
            :aria-label="(visible[field.name] ? 'Ocultar ' : 'Mostrar ') + field.label.toLowerCase()"
            @click="visible[field.name] = !visible[field.name]">
            <span :style="{ '--eye': `url(${JSON.stringify(visible[field.name] ? eyeSlash : eye)})` }"></span>
          </button>
        </div>
        <small v-if="field.name === 'next'" id="password-hint">Mínimo 6 caracteres.</small>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <footer>
        <button type="button" :disabled="saving" @click="close">Cancelar</button>
        <button class="primary" type="submit" :disabled="saving">{{ saving ? 'Actualizando…' : 'Actualizar contraseña' }}</button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
dialog {
  width: min(460px, 100vw - 2rem);
  max-width: none;
  max-height: calc(100dvh - 2rem);
  margin: auto;
  padding: clamp(1rem, 4vw, 1.5rem);
  border: 1px solid var(--panel-border, #dbe3ee);
  border-radius: 18px;
  color: var(--paper, #0f172a);
  background: var(--panel-bg, white);
  box-shadow: 0 20px 60px #02061740;
  overscroll-behavior: contain;
}
dialog::backdrop { background: #0f172a80; backdrop-filter: blur(3px); }
header, footer { display: flex; align-items: center; gap: .65rem; }
header { justify-content: space-between; }
h2 { font-size: 1.45rem; font-weight: 700; margin: 0; outline: none; }
p, small { color: var(--muted, #526479); }
p { margin: .4rem 0; font-size: .93rem; }
.field { margin-top: .85rem; }
label { font-size: .9rem; font-weight: 600; }
.control { position: relative; margin-top: .25rem; }
input, button { border: 1px solid var(--input-border, #cbd5e1); border-radius: 10px; font-family: inherit; }
input { width: 100%; padding: .6rem 3rem .6rem .75rem; font-size: 1rem; line-height: 1.5; color: inherit; background: var(--input-bg, white); }
button { min-height: 42px; padding: .55rem .85rem; font-weight: 600; font-size: .9rem; cursor: pointer; color: var(--brass, #0369a1); background: transparent; }
.close, .show { width: 42px; padding: 0; border: 0; font-size: 1.6rem; }
.show { position: absolute; top: 50%; right: 2px; transform: translateY(-50%); display: grid; place-items: center; }
.show span { width: 19px; height: 19px; background: currentColor; mask: var(--eye) center / contain no-repeat; -webkit-mask: var(--eye) center / contain no-repeat; }
button:enabled:hover { background: var(--tint, #f0f9ff); }
.primary { color: white; border-color: transparent; background: var(--action-bg, #0369a1); }
.primary:enabled:hover { background: var(--action-hover, #075985); }
button:disabled { opacity: .55; cursor: default; }
input:focus, button:focus-visible { outline: 2px solid var(--brass, #0369a1); outline-offset: 2px; }
footer { justify-content: flex-end; flex-wrap: wrap; margin-top: 1.25rem; }
[role="alert"] { color: var(--danger, #b91c1c); }
[role="status"] { color: var(--success, #166534); }
@media (max-width: 420px) { footer button { width: 100%; } }
</style>
