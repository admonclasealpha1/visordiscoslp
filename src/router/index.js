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
        { path: '', name: 'dashboard', component: () => import('../views/DashboardView.vue') },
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
  if (!to.meta.requiresAuth && to.name !== 'login') return
  await auth.authStateReady()
  if (to.name === 'login') return auth.currentUser ? { name: 'shelf' } : true
  if (!auth.currentUser) return { name: 'login' }
  await useAuthStore().prepareProfile()
})

export default router
