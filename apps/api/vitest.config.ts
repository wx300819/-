import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    setupFiles: ['./test/setup.ts'],
    // 这些测试只覆盖纯逻辑（密码哈希、JWT、序列化、限流桶），不需要数据库
    testTimeout: 20_000,
  },
});
