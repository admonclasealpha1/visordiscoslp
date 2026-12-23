import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { auth } from '@/services/firebase'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'shelf', component: () => import('../views/ShelfView.vue') },
    { path: '/bluetooth', name: 'bluetooth', component: () => import('../views/BluetoothLab.vue') },
    { path: '/login', name: 'login', component: () => import('../views/LoginView.vue') },
    {
      path: '/gestion',
      component: () => import('../CatalogLayout.vue'),
      meta: { requiresAuth: true },
      children: [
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
  if (!to.meta.requiresAuth) return
  await auth.authStateReady()
  if (!auth.currentUser) return { name: 'login' }
  await useAuthStore().prepareProfile()
})

export default router
