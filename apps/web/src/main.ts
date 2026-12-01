import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { router } from './router';
import { useAuthStore } from './stores/auth';
import './styles/main.css';

async function bootstrap(): Promise<void> {
  // 演示模式：静态托管也能跑，所有 /api/v1 请求由浏览器内存应答
  if (import.meta.env.VITE_DEMO_MODE === '1') {
    const { useDemoAdapter } = await import('./api/http');
    const { demoAdapter } = await import('./demo/adapter');
    useDemoAdapter(demoAdapter);
  }

  const app = createApp(App);
  const pinia = createPinia();

  app.use(pinia);

  // 先恢复登录态再挂载路由：否则刷新页面时守卫会在 user 还没加载完就把人踢去登录页
  const auth = useAuthStore(pinia);
  await auth.bootstrap();

  app.use(router);
  app.mount('#app');
}

void bootstrap();
