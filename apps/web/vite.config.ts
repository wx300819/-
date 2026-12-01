import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';

// 开发期把 /api 代理到本地后端，避免前端代码里写死 http://localhost:3000
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
  // GitHub Pages 这类子路径部署时由 VITE_BASE 指定（见 .env.demo）
  base: env.VITE_BASE || '/',
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    host: true, // 允许手机在同一局域网访问（真机调试必需）
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'es2020',
    // 演示站的 sourcemap 会让产物大十倍（Pages 有体积限制），关掉
    sourcemap: mode !== 'demo',
    // 演示模式单独输出目录，避免覆盖正式产物
    outDir: mode === 'demo' ? 'dist-demo' : 'dist',
  },
  };
});
