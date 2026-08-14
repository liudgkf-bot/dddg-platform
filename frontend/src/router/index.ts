import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/login',
      component: () => import('../views/LoginView.vue'),
      meta: { public: true },
    },
    { path: '/', redirect: '/hall' },
    { path: '/hall', component: () => import('../views/HallView.vue') },
    { path: '/publish', component: () => import('../views/PublishView.vue') },
    {
      path: '/demands/:id',
      component: () => import('../views/DemandDetailView.vue'),
    },
    { path: '/orders', component: () => import('../views/OrdersView.vue') },
    { path: '/profile', component: () => import('../views/ProfileView.vue') },
  ],
})

// 登录守卫：未登录跳转登录页
router.beforeEach((to) => {
  if (!to.meta.public && !localStorage.getItem('token')) return '/login'
})

export default router
