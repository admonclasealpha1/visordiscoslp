<script setup>
import { computed, nextTick, ref } from 'vue'
import { suggestionKey } from '@/services/catalogSuggestions'

const props = defineProps({
  field: { type: String, required: true },
  label: { type: String, required: true },
  placeholder: String,
  options: { type: Array, required: true },
})
const model = defineModel({ type: String, default: '' })
const open = ref(false)
const typed = ref(false)
const active = ref(-1)
const list = ref(null)
const limit = ref(40)
const listId = computed(() => 'suggestions-' + props.field)
const matches = computed(() => {
  const key = typed.value ? suggestionKey(model.value) : ''
  return key ? props.options.filter(option => option.key.includes(key)) : props.options
})
const entries = computed(() => {
  const result = matches.value.slice(0, limit.value)
  const raw = model.value.trim()
  if (typed.value && raw && !matches.value.some(option => option.value === raw)) {
    result.push({ value: raw, custom: true })
  }
  return result
})
const expanded = computed(() => open.value && entries.value.length > 0)

function show(filter = false) {
  typed.value = filter
  active.value = -1
  open.value = true
  limit.value = 40
  if (list.value) list.value.scrollTop = 0
}
function close() {
  open.value = false
  active.value = -1
}
function choose(option) {
  model.value = option.value
  close()
}
function navigate(event) {
  if (event.isComposing) return
  if (event.key === 'Escape') return close()
  if (event.key === 'Enter' && expanded.value) {
    event.preventDefault()
    if (entries.value[active.value]) choose(entries.value[active.value])
    else close()
    return
  }
  if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return
  if (!open.value) show()
  if (!expanded.value) return
  event.preventDefault()
  const down = event.key === 'ArrowDown'
  if (down && active.value === entries.value.length - 1) limit.value += 40
  const last = entries.value.length - 1
  active.value = down ? Math.min(last, active.value + 1) : active.value <= 0 ? last : active.value - 1
  nextTick(() => list.value?.children[active.value]?.scrollIntoView({ block: 'nearest' }))
}
function loadMore({ target }) {
  if (target.scrollHeight - target.scrollTop - target.clientHeight < 60) limit.value += 40
}
</script>

<template>
  <div class="catalog-field">
    <label :for="field">{{ label }}</label>
    <input :id="field" v-model="model" type="text" :placeholder="placeholder"
      autocomplete="off" role="combobox" aria-autocomplete="list"
      :aria-expanded="expanded" :aria-controls="expanded ? listId : undefined"
      :aria-activedescendant="expanded && active >= 0 ? listId + '-' + active : undefined"
      @focus="show()" @click="!open && show()" @input="show(true)" @blur="close" @keydown="navigate">
    <ul v-if="expanded" :id="listId" ref="list" role="listbox" :aria-label="label"
      @mousedown.prevent @scroll="loadMore">
      <li v-for="(option, index) in entries" :key="option.value" :id="listId + '-' + index"
        role="option" :aria-selected="active === index" @click="choose(option)">
        <span v-if="option.custom" class="custom">Usar «{{ option.value }}»</span>
        <template v-else>
          <span>{{ option.value }}</span>
          <small>{{ option.count }} {{ option.count === 1 ? 'disco' : 'discos' }}</small>
        </template>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.catalog-field { position: relative; min-width: 0; color: var(--paper, #0f172a); font-size: .95rem; }
label { display: block; margin-bottom: .35rem; }
input {
  width: 100%; border: 1px solid var(--input-border, #d1d5db); border-radius: 10px; padding: .65rem 2rem .65rem .75rem;
  font-size: 1rem; background: var(--input-bg, white); transition: border-color .2s, box-shadow .2s;
}
.catalog-field::after {
  content: ''; position: absolute; right: .9rem; top: 2.85rem; pointer-events: none;
  width: .42rem; height: .42rem; border: solid #64748b; border-width: 0 1.5px 1.5px 0; transform: rotate(45deg);
}
input:focus { outline: none; border-color: #0ea5e9; box-shadow: 0 0 0 4px #0ea5e926; }
ul {
  position: absolute; z-index: 8; left: 0; right: 0; margin: .35rem 0 0; padding: .25rem;
  list-style: none; background: var(--panel-bg, white); border: 1px solid var(--panel-border, #e5e7eb); border-radius: 10px;
  max-height: min(16rem, 35dvh); overflow-y: auto; overscroll-behavior: contain;
  box-shadow: 0 10px 30px #0f172a1a;
}
li { display: flex; align-items: center; justify-content: space-between; gap: .5rem; cursor: pointer; padding: .55rem; border-radius: 7px; overflow-wrap: anywhere; }
li:hover, li[aria-selected=true] { background: var(--tint, #f0f9ff); color: var(--brass, #0369a1); }
small { color: var(--muted, #64748b); white-space: nowrap; }
.custom { color: var(--brass, #0369a1); font-weight: 600; }
</style>
