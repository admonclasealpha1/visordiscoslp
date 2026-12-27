<script setup>
import { computed, onMounted } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useLpStore } from '@/stores/lp'
import { useShareStore } from '@/stores/share'
import { storeToRefs } from 'pinia'

const lpStore = useLpStore()
const session = useAuthStore()
const { loading } = storeToRefs(lpStore)
const items = computed(() => session.preferences.showShared
  ? lpStore.items
  : lpStore.items.filter(lp => !lp.isShared))
const shareStore = useShareStore()
const { invites, loading: invitesLoading } = storeToRefs(shareStore)

onMounted(() => {
  lpStore.fetchAll()
  shareStore.fetchPendingInvites()
})

const total = computed(() => items.value.length)
const withCover = computed(() => items.value.filter((lp) => lp.coverFrontUrl).length)
const withSideA = computed(() => items.value.filter((lp) => lp.sideAUrl).length)

const byField = (field) =>
  Object.entries(
    items.value.reduce((acc, lp) => {
      const key = lp[field] || 'Sin definir'
      acc[key] = (acc[key] || 0) + 1
      return acc
    }, {})
  )
const byFormat = computed(() => byField('format'))
const byCountry = computed(() => byField('country'))
const byLabel = computed(() => byField('label'))

const acceptInvite = async (inviteId) => {
  await shareStore.acceptInvite(inviteId)
  await lpStore.fetchAll()
}

const rejectInvite = async (inviteId) => {
  await shareStore.rejectInvite(inviteId)
}
</script>

<template>
  <main class="page">
    <header class="page__header">
      <div>
        <h1>Resumen de la colección</h1>
        <p class="muted">Totales, carátulas y distribución por formato, país y sello.</p>
      </div>
    </header>

    <section class="cards">
      <article class="stat">
        <p class="eyebrow">LPs indexados</p>
        <h2>{{ loading ? '…' : total }}</h2>
      </article>
      <article class="stat">
        <p class="eyebrow">Con carátula frontal</p>
        <h2>{{ loading ? '…' : withCover }} / {{ total }}</h2>
      </article>
      <article class="stat">
        <p class="eyebrow">Con foto Lado A</p>
        <h2>{{ loading ? '…' : withSideA }} / {{ total }}</h2>
      </article>
    </section>

    <section class="card" v-if="invitesLoading || invites.length">
      <h3>Invitaciones pendientes</h3>
      <p v-if="invitesLoading" class="muted">Cargando invitaciones...</p>
      <ul v-else class="invite-list">
        <li v-for="invite in invites" :key="invite.id">
          <div>
            <strong>{{ invite.album || 'LP compartido' }}</strong>
            <p class="muted">{{ invite.artist || 'Artista' }} · {{ invite.ownerEmail || invite.ownerUid }}</p>
          </div>
          <div class="invite-actions">
            <button type="button" @click="acceptInvite(invite.id)">Aceptar</button>
            <button type="button" class="ghost" @click="rejectInvite(invite.id)">Rechazar</button>
          </div>
        </li>
      </ul>
    </section>

    <section class="grid">
      <article class="card">
        <h3>Por formato</h3>
        <ul>
          <li v-for="[key, count] in byFormat" :key="key">{{ key }}: {{ count }}</li>
        </ul>
      </article>
      <article class="card">
        <h3>Por país</h3>
        <ul>
          <li v-for="[key, count] in byCountry" :key="key">{{ key }}: {{ count }}</li>
        </ul>
      </article>
      <article class="card">
        <h3>Por sello</h3>
        <ul>
          <li v-for="[key, count] in byLabel" :key="key">{{ key }}: {{ count }}</li>
        </ul>
      </article>
    </section>
  </main>
</template>

<style scoped>
.page {
  max-width: 1080px;
  margin: 0 auto;
  padding: var(--heading-space) 1.25rem 3rem;
}
.page__header {
  margin-bottom: 1rem;
}
.eyebrow {
  letter-spacing: 0.04em;
  text-transform: uppercase;
  font-size: 0.8rem;
  color: var(--muted, #6b7280);
  margin: 0 0 0.25rem;
}
.muted {
  margin: 0;
  color: var(--muted, #6b7280);
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 0.75rem;
  margin-bottom: 1rem;
}
.stat {
  background: var(--subtle-bg, #f8fafc);
  border: 1px solid var(--panel-border, #e5e7eb);
  border-radius: 12px;
  padding: 1rem;
}
.stat h2 {
  margin: 0.25rem 0 0;
  font-size: 1.8rem;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 0.75rem;
}
.card {
  background: var(--panel-bg, #ffffff);
  border: 1px solid var(--panel-border, #e5e7eb);
  border-radius: 12px;
  padding: 1rem;
  box-shadow: 0 8px 25px rgba(15, 23, 42, 0.05);
}
.card ul {
  margin: 0.5rem 0 0;
  padding-left: 1.1rem;
  display: grid;
  gap: 0.25rem;
}
.invite-list {
  list-style: none;
  padding: 0;
  margin: 0.75rem 0 0;
  display: grid;
  gap: 0.75rem;
}
.invite-list li {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  align-items: center;
  padding: 0.85rem;
  border: 1px solid var(--panel-border, #e5e7eb);
  border-radius: 10px;
  background: var(--subtle-bg, #f8fafc);
}
.invite-actions {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}
</style>
