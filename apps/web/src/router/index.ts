import { createRouter, createWebHashHistory, createWebHistory, type RouteRecordRaw } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'home',
    component: () => import('@/views/MapView.vue'),
    meta: { tabBar: true, title: '地图' },
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { guestOnly: true, title: '登录' },
  },
  {
    path: '/register',
    name: 'register',
    component: () => import('@/views/RegisterView.vue'),
    meta: { guestOnly: true, title: '注册' },
  },
  {
    path: '/upload',
    name: 'upload',
    component: () => import('@/views/UploadView.vue'),
    meta: { requiresAuth: true, tabBar: true, title: '记录一只猫' },
  },
  {
    path: '/cats/:id/sightings/new',
    name: 'cat-sighting-new',
    component: () => import('@/views/UploadView.vue'),
    meta: { requiresAuth: true, title: '追加观测' },
  },
  {
    path: '/cats/:id/edit',
    name: 'cat-edit',
    component: () => import('@/views/UploadView.vue'),
    meta: { requiresAuth: true, title: '编辑猫档案' },
  },
  {
    path: '/sightings/:sightingId/edit',
    name: 'sighting-edit',
    component: () => import('@/views/UploadView.vue'),
    meta: { requiresAuth: true, title: '编辑观测' },
  },
  {
    path: '/cats/:id',
    name: 'cat-detail',
    component: () => import('@/views/CatDetailView.vue'),
    meta: { title: '猫档案' },
  },
  {
    path: '/me',
    name: 'profile',
    component: () => import('@/views/ProfileView.vue'),
    meta: { requiresAuth: true, tabBar: true, title: '我的' },
  },
  {
    path: '/notifications',
    name: 'notifications',
    component: () => import('@/views/NotificationsView.vue'),
    meta: { requiresAuth: true, title: '通知' },
  },
  {
    path: '/admin',
    name: 'admin',
    component: () => import('@/views/AdminView.vue'),
    // requiresAdmin 在守卫里单独判断：非管理员不该看到「无权限」的空白页
    meta: { requiresAuth: true, requiresAdmin: true, title: '管理后台' },
  },
  {
    path: '/terms',
    name: 'terms',
    component: () => import('@/views/TermsView.vue'),
    meta: { title: '用户协议' },
  },
  {
    // 短链落地页必须排在 catchAll 之前；它本身不需要登录，扫码的人直接能看到档案
    path: '/s/:code',
    name: 'share',
    component: () => import('@/views/ShareView.vue'),
    meta: { title: '分享' },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/views/NotFoundView.vue'),
    meta: { title: '页面不存在' },
  },
];

// 演示模式部署在静态托管上（没有服务端 rewrite），用 hash 路由最省事
export const router = createRouter({
  history: import.meta.env.VITE_DEMO_MODE === '1' ? createWebHashHistory() : createWebHistory(),
  routes,
  scrollBehavior(_to, _from, saved) {
    return saved ?? { top: 0 };
  },
});

/**
 * 路由守卫：
 *  - requiresAuth：登录后才能进（去登录页时带上 redirect，登录后跳回来）
 *  - requiresAdmin：管理员才能进；普通用户直接回首页，不给一个没内容的空页面
 *  - guestOnly：已登录的人不该再看到登录/注册页
 */
router.beforeEach(async (to) => {
  const auth = useAuthStore();

  if (!auth.bootstrapped) {
    await auth.bootstrap();
  }

  if (to.meta.requiresAuth && !auth.isLoggedIn) {
    return { name: 'login', query: { redirect: to.fullPath } };
  }

  if (to.meta.requiresAdmin && !auth.isAdmin) {
    return { name: 'home' };
  }

  if (to.meta.guestOnly && auth.isLoggedIn) {
    return { name: 'home' };
  }

  return true;
});

router.afterEach((to) => {
  const title = typeof to.meta.title === 'string' ? to.meta.title : '';
  document.title = title ? `${title} · 中南大学流浪猫地图` : '中南大学流浪猫地图';
});
