import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { auth } from '@/services/firebase'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: { name: 'shelf' } },
    { path: '/login', name: 'login', component: () => import('../views/LoginView.vue') },
    {
      path: '/gestion',
      component: () => import('../CatalogLayout.vue'),
      meta: { requiresAuth: true },
      children: [
        { path: '/bluetooth', name: 'bluetooth', meta: { requiresAuth: false }, component: () => import('../views/BluetoothLab.vue') },
        { path: '/estanteria', name: 'shelf', component: () => import('../views/ShelfView.vue') },
        { path: '', redirect: { name: 'my-collection' } },
        { path: '/mi-coleccion', name: 'my-collection', component: () => import('../views/MyCollectionView.vue') },
        { path: '/lps', name: 'lps', component: () => import('../views/HomeView.vue') },
        { path: '/lp/nuevo', name: 'lp-new', component: () => import('../views/LpEditView.vue') },
        { path: '/lp/:id', name: 'lp-edit', component: () => import('../views/LpEditView.vue') },
        { path: '/reconocer', name: 'recognize', component: () => import('../views/RecognizeView.vue') },
        { path: '/escuchar/:id', name: 'listen', component: () => import('../views/ListenView.vue') },
        { path: '/buscar', name: 'semantic-search', component: () => import('../views/SemanticSearchView.vue') },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

router.beforeEach(async to => {
  await auth.authStateReady()
  if (!auth.currentUser) return to.meta.requiresAuth ? { name: 'login' } : true
  const session = useAuthStore()
  try {
    await session.loadPreferences()
  } catch (error) {
    console.warn('Preferencias pendientes de sincronización', error.code)
  }
  const start = session.preferences.startPage
  if (to.name === 'login' || (to.redirectedFrom?.path === '/' && to.name !== start)) {
    return { name: start }
  }
  if (to.meta.requiresAuth) await session.prepareProfile()
})

export default router
