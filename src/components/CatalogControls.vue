<script setup>
import { ref } from 'vue'
import { searchFields } from '@/services/catalogSearch'
import { filterFields } from '@/services/catalogFilters'
import { listSortFields } from '@/services/preferences'
import { locationCodeStyle } from '@/services/locationCodeStyle'
import ascendingIcon from 'bootstrap-icons/icons/sort-up.svg'
import descendingIcon from 'bootstrap-icons/icons/sort-down.svg'
import searchIcon from 'bootstrap-icons/icons/search.svg'
import clearIcon from 'bootstrap-icons/icons/x-lg.svg'
import slidersIcon from 'bootstrap-icons/icons/sliders.svg'

const iconStyle = src => ({ '--icon': `url(${JSON.stringify(src)})` })

const props = defineProps({
  query: { type: Object, required: true },
  shelf: Boolean,
})
const emit = defineEmits(['submit'])
const {
  semantic, term, searchField, searchMode, searchLabel, preferences, filters, activeFilters, filtersOpen,
  options, years, colors, subgenres, resetFilters, changeFilter, sortField, descending,
} = props.query
const searchInput = ref(null)
function clearSearch() {
  term.value = ''
  searchInput.value?.focus()
}
function onEscape(event) {
  if (term.value) {
    event.stopPropagation()
    clearSearch()
  }
}
function handleSearch() {
  searchInput.value?.blur()
  emit('submit')
}
defineExpose({ clearSearch, focus: () => searchInput.value?.focus() })
</script>

<template>
  <div class="page__header catalog-controls" :class="{ 'shelf-controls': shelf }">
    <form class="catalog-search" role="search" @submit.prevent="handleSearch">
      <div class="search-box">
        <select v-model="searchField" aria-label="Buscar en" title="Buscar en">
          <optgroup label="LPs">
            <option v-for="(label, field) in searchFields" :key="field" :value="field">{{ label }}</option>
          </optgroup>
          <option value="collections">Colecciones</option>
        </select>
        <input id="artist" ref="searchInput" v-model="term" @keydown.esc.prevent="onEscape" type="search" autocomplete="off"
          :aria-label="searchLabel" :title="searchLabel"
          :placeholder="semantic ? 'Filtrar resultados…' : 'Buscar…'"
        />
        <button v-if="term" type="button" class="tool" aria-label="Limpiar búsqueda"
          :style="iconStyle(clearIcon)" @click="clearSearch"></button>
        <button type="submit" class="tool" :aria-label="semantic ? 'Filtrar resultados' : shelf ? 'Ver resultados' : 'Buscar'" :style="iconStyle(searchIcon)"></button>
      </div>
      <button v-if="searchMode === 'lps'" class="tool filter-toggle" type="button"
        :style="iconStyle(slidersIcon)" :aria-expanded="filtersOpen" aria-controls="catalog-filters"
        :aria-label="activeFilters ? 'Filtros activos (' + activeFilters + ')' : 'Filtros'"
        @click="filtersOpen = !filtersOpen">
        <span>Filtros</span><b v-if="activeFilters">{{ activeFilters }}</b>
      </button>
      <div v-if="filtersOpen && searchMode === 'lps'" class="filter-panel" id="catalog-filters">
        <label v-for="(label, key) in filterFields" :key="key">{{ label }}
          <select :value="filters[key]" :aria-label="label" @change="changeFilter(key, $event.target.value)">
            <option value="">Todos</option>
            <option v-for="value in key === 'subgenre' ? subgenres : options[key]" :key="value">{{ value }}</option>
          </select>
        </label>
        <label v-for="key in ['from', 'to']" :key="key">{{ key === 'from' ? 'Desde el año' : 'Hasta el año' }}
          <select :value="filters[key]" @change="changeFilter(key, $event.target.value)">
            <option value="">Sin límite</option>
            <option v-for="year in years" :key="year">{{ year }}</option>
          </select>
        </label>
        <label>Discos
          <select :value="filters.ownership" :disabled="!preferences.showShared"
            @change="changeFilter('ownership', $event.target.value)">
            <option value="">{{ preferences.showShared ? 'Todos' : 'Solo propios' }}</option>
            <option value="owned">Propios</option>
            <option value="shared">Compartidos conmigo</option>
          </select>
        </label>
        <button type="button" class="ghost" :disabled="!activeFilters" @click="resetFilters">Limpiar filtros</button>
        <div v-if="colors.length" class="filter-colors" role="group" aria-label="Color de ubicación">
          <span>Color de ubicación</span>
          <button v-for="{ value, count } in colors" :key="value" type="button"
            :style="locationCodeStyle(value)" :aria-pressed="filters.locationColor === value"
            :aria-label="value" :title="value + ' · ' + count + (count === 1 ? ' disco' : ' discos')"
            @click="changeFilter('locationColor', filters.locationColor === value ? '' : value)">
            {{ filters.locationColor === value ? '✓' : '' }}
          </button>
        </div>
      </div>
    </form>

    <div class="catalog-tools">
      <slot name="count" />
      <div v-if="searchMode === 'lps'" class="sort-controls" role="group" aria-label="Orden de los discos">
        <label for="catalog-order">Ordenar por</label>
        <select id="catalog-order" v-model="sortField">
          <option v-if="semantic" value="relevance">Relevancia</option>
          <option v-for="(label, field) in listSortFields" :key="field" :value="field">{{ label }}</option>
        </select>
        <button v-if="sortField !== 'relevance'" type="button" class="tool"
          :style="iconStyle(descending ? descendingIcon : ascendingIcon)"
          :aria-label="descending ? 'Descendente · Cambiar a ascendente' : 'Ascendente · Cambiar a descendente'"
          @click="descending = !descending"></button>
      </div>
      <slot />
    </div>
  </div>
</template>

<style scoped src="../assets/catalogTools.css"></style>
<style scoped>
.catalog-controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: .75rem;
}
.search-box, .catalog-tools { display: flex; align-items: center; }
.catalog-tools { justify-content: space-between; gap: .75rem; }
.catalog-search {
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  gap: .5rem;
}
.search-box, .page__header .filter-toggle {
  border: 1px solid var(--input-border, #d1d5db);
  background: var(--input-bg, white);
  border-radius: 12px;
}
.search-box {
  flex: 1;
  min-width: 0;
  padding: 2px;
}
.search-box:focus-within {
  border-color: var(--brass, #0369a1);
  box-shadow: 0 0 0 3px rgb(14 165 233 / 15%);
}
.search-box select {
  font-size: .875rem;
  font-weight: 600;
  color: var(--brass, #0369a1);
  border: none;
  field-sizing: content;
  max-width: 42%;
}
.search-box input {
  min-width: 0;
  flex: 1;
  font: inherit;
  color: inherit;
  padding: 0 .75rem;
  text-overflow: ellipsis;
  background: transparent;
  border: 0;
  border-left: 1px solid var(--panel-border, #d1d5db);
  outline: none;
}
.search-box input::-webkit-search-cancel-button { display: none; }
.page__header .filter-toggle {
  width: auto;
  height: auto;
  gap: .5rem;
  padding: 0 1rem;
}
.filter-panel {
  flex-basis: 100%;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  align-items: end;
  gap: .7rem;
  padding: .85rem;
  border-radius: 14px;
  background: var(--panel-bg, white);
  border: 1px solid var(--panel-border, #e2e8f0);
  font-size: .875rem;
}
.filter-panel label {
  display: grid;
  min-width: 0;
  gap: .2rem;
}
.filter-panel select, .filter-panel .ghost {
  width: 100%;
  min-width: 0;
  min-height: 40px;
  padding-inline: .55rem;
}
.filter-panel .ghost:disabled { cursor: default; opacity: .5; }
.filter-colors {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: .55rem;
  border-top: 1px solid var(--panel-border, #e2e8f0);
  padding-top: .65rem;
}
.filter-colors button {
  width: 30px;
  height: 30px;
  padding: 0;
  border-radius: 50%;
  border: 1px solid var(--input-border, #cbd5e1);
}
.filter-colors button[aria-pressed="true"] {
  outline: 2px solid var(--brass, #0369a1);
  outline-offset: 2px;
}
@media (max-width: 820px) {
  .filter-panel { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .filter-panel .ghost { grid-column: 1 / -1; }
}
@media (max-width: 560px) {
  .filter-panel { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; padding: .65rem; }
  .filter-panel .ghost { grid-column: auto; }
  .filter-colors span { flex-basis: 100%; }
}
.catalog-tools {
  flex-wrap: wrap;
  font-size: .9rem;
}
.sort-controls {
  display: flex;
  align-items: center;
  gap: .35rem;
  max-width: 100%;
}
.sort-controls label { white-space: nowrap; }
.sort-controls select { min-width: 0; max-width: 12rem; }
@media (max-width: 700px) {
  .sort-controls label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .sort-controls select { max-width: 10rem; }
}
@media (max-width: 560px) {
  .page__header .filter-toggle { padding: 0 .7rem; }
  .filter-toggle span { display: none; }
  .catalog-tools { gap: .4rem; }
  .search-box input { padding-inline: .4rem; }
  .search-box input::placeholder { text-overflow: ellipsis; }
  .search-box select { padding-inline: .2rem; max-width: 55%; }
  .search-box .tool { width: 34px; }
}
@media (max-width: 374px) {
  .search-box { flex-wrap: wrap; }
  .search-box select { flex-basis: 100%; max-width: 100%; }
  .search-box input { border-left: 0; }
  .page__header .filter-toggle { align-self: flex-end; height: 44px; }
}
</style>
