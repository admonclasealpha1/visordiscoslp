<script setup>
import { computed, ref, watch } from 'vue'
import { distribution, summarize } from '@/services/collectionStats'

const props = defineProps({ records: { type: Array, required: true }, showShared: Boolean })
const scope = ref('all')
const field = ref('format')
const expanded = ref(false)
const fields = { format: 'Formato', country: 'País', label: 'Sello', genre: 'Género', decade: 'Década' }
const owned = computed(() => props.records.filter(lp => !lp.isShared))
const shared = computed(() => props.records.filter(lp => lp.isShared))
const showFilters = computed(() => props.showShared && shared.value.length > 0)
watch(showFilters, () => { scope.value = 'all' })
const selected = computed(() => {
  if (!showFilters.value || scope.value === 'owned') return owned.value
  return scope.value === 'shared' ? shared.value : props.records
})
const summary = computed(() => summarize(selected.value))
const photos = computed(() => ({
  'Carátula frontal': selected.value.filter(lp => lp.coverFrontUrl).length,
  'Foto del lado A': selected.value.filter(lp => lp.sideAUrl).length,
}))
const groups = computed(() => distribution(selected.value, field.value))
</script>

<template>
  <section aria-label="Resumen de discos">
    <dl>
      <div v-for="(count, label) in summary" :key="label"><dt>{{ label }}</dt><dd>{{ count }}</dd></div>
    </dl>
    <div v-if="showFilters" class="scope" role="group" aria-label="Discos incluidos en las estadísticas">
      <button v-for="(label, value) in { all: 'Todos', owned: 'Propios (' + owned.length + ')', shared: 'Compartidos (' + shared.length + ')' }"
        :key="value" :aria-pressed="scope === value" @click="scope = value">{{ label }}</button>
    </div>
    <details @toggle="expanded = $event.target.open">
      <summary>Estadísticas de la colección</summary>
      <p v-if="!selected.length">No hay discos en esta selección.</p>
      <div v-else-if="expanded" class="columns">
        <div>
          <h3>Fotografías registradas</h3>
          <div v-for="(count, label) in photos" :key="label" class="metric">
            <div class="row"><span>{{ label }}</span><b>{{ count }} / {{ selected.length }}</b></div>
            <progress :aria-label="label" :value="count" :max="selected.length" />
          </div>
        </div>
        <div>
          <label>Distribución por
            <select v-model="field">
              <option v-for="(label, value) in fields" :key="value" :value="value">{{ label }}</option>
            </select>
          </label>
          <ul :key="field + scope" tabindex="0" :aria-label="fields[field]">
            <li v-for="group in groups" :key="group.label" class="row">
              <span>{{ group.label }}</span><b>{{ group.count }}</b>
            </li>
          </ul>
        </div>
      </div>
    </details>
  </section>
</template>

<style scoped>
dl { display: grid; grid-template-columns: repeat(5,1fr); padding: 1rem 0; margin: 0; line-height: 1.3; }
dl div { display: flex; flex-direction: column-reverse; text-align: center; }
dl div + div { border-left: 1px solid var(--line); }
dd { font-size: 1.45rem; font-weight: 700; margin: 0; }
dt { color: var(--quiet); font-size: .88rem; }
.scope { display: flex; justify-content: center; gap: .3rem; padding: 0 .3rem .9rem; flex-wrap: wrap; }
button, select { cursor: pointer; font: inherit; font-size: .88rem; padding: .35rem .85rem; border-radius: 2rem; color: var(--accent); background: var(--card); border: 1px solid var(--line); }
button[aria-pressed=true] { background: var(--action-bg,#0369a1); color: white; }
button:hover { box-shadow: inset 0 0 0 1px currentColor; }
details { border-top: 1px solid var(--line); padding: .8rem 1.2rem; }
summary { cursor: pointer; color: var(--accent); font-weight: 600; }
.columns { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 2rem; padding: .8rem 0; }
h3,label { margin: 0; font-size: 1rem; font-weight: 650; display: flex; align-items: center; justify-content: space-between; min-height: 2.3rem; }
.row { display: flex; justify-content: space-between; gap: 1rem; color: var(--quiet); font-size: .9rem; padding: .4rem 0; }
b { color: var(--accent); white-space: nowrap; }
progress { display: block; width: 100%; accent-color: var(--action-bg,#0369a1); height: .85rem; }
.metric + .metric { margin-top: .7rem; }
ul { padding: 0 .5rem 0 0; margin: .25rem 0 0; max-height: 14rem; overflow-y: auto; }
li + li { border-top: 1px solid var(--line); }
@media (max-width: 680px) {
  dt { font-size: .73rem; }
  dd { font-size: 1.2rem; }
  button { font-size: .78rem; padding: .35rem .5rem; }
  .columns { grid-template-columns: 1fr; gap: 1rem; }
}
</style>
