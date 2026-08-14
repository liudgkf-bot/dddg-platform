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
    { path: '/publish/:id?', component: () => import('../views/PublishView.vue') },
    {
      path: '/demands/:id',
      component: () => import('../views/DemandDetailView.vue'),
    },
    { path: '/orders', component: () => import('../views/OrdersView.vue') },
    { path: '/profile', component: () => import('../views/ProfileView.vue') },
    { path: '/messages', component: () => import('../views/MessagesView.vue') },
    { path: '/wallet', component: () => import('../views/WalletView.vue') },
    { path: '/dashboard', component: () => import('../views/DashboardView.vue') },
    // 管理后台：仅 ADMIN 角色
    {
      path: '/admin',
      component: () => import('../views/admin/AdminLayout.vue'),
      meta: { roles: ['ADMIN'] },
      redirect: '/admin/audit',
      children: [
        { path: 'audit', component: () => import('../views/admin/AdminAudit.vue') },
        { path: 'demands', component: () => import('../views/admin/AdminDemands.vue') },
        { path: 'orders', component: () => import('../views/admin/AdminOrders.vue') },
        { path: 'withdrawals', component: () => import('../views/admin/AdminWithdrawals.vue') },
        { path: 'reviews', component: () => import('../views/admin/AdminReviews.vue') },
        { path: 'logs', component: () => import('../views/admin/AdminAuditLogs.vue') },
        { path: 'dashboard', component: () => import('../views/admin/AdminDashboard.vue') },
      ],
    },
  ],
})

// 登录守卫：未登录跳登录页；角色不匹配回大厅
router.beforeEach((to) => {
  if (!to.meta.public && !localStorage.getItem('token')) return '/login'
  const roles = to.meta.roles as string[] | undefined
  if (roles?.length) {
    const user = JSON.parse(localStorage.getItem('user') || 'null')
    if (!user || !roles.includes(user.role)) return '/hall'
  }
})

export default router
