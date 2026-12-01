<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const items = computed(() => [
  { name: 'home', label: '地图', icon: '🗺️', to: '/', disabled: false },
  // 未登录也能点：路由守卫会把 redirect 带上，登录后直接回到上传页
  { name: 'upload', label: '上传', icon: '➕', to: '/upload', disabled: false },
  { name: 'profile', label: auth.isLoggedIn ? '我的' : '登录', icon: '🐾', to: auth.isLoggedIn ? '/me' : '/login', disabled: false },
]);

const active = computed(() => route.name);

function go(to: string, disabled?: boolean): void {
  if (disabled) return;
  void router.push(to);
}
</script>

<template>
  <nav class="tabbar" aria-label="主导航">
    <button
      v-for="item in items"
      :key="item.name"
      type="button"
      class="tabbar__item"
      :class="{ 'is-active': active === item.name || (item.name === 'profile' && active === 'profile'), 'is-disabled': item.disabled }"
      :aria-disabled="item.disabled ? 'true' : 'false'"
      @click="go(item.to, item.disabled)"
    >
      <span class="tabbar__icon">{{ item.icon }}</span>
      <span class="tabbar__label">{{ item.label }}</span>
      <span v-if="item.disabled" class="tabbar__badge">即将开放</span>
    </button>
  </nav>
</template>

<style scoped>
.tabbar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  height: calc(var(--tabbar-h) + env(safe-area-inset-bottom, 0px));
  padding-bottom: env(safe-area-inset-bottom, 0px);
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  background: rgba(255, 255, 255, 0.94);
  backdrop-filter: blur(12px);
  border-top: 1px solid var(--c-border);
  z-index: 50;
}

.tabbar__item {
  position: relative;
  border: 0;
  background: transparent;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  color: var(--c-text-muted);
  font-size: 11px;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.tabbar__item.is-active {
  color: var(--c-primary);
}

.tabbar__item.is-disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.tabbar__icon {
  font-size: 20px;
  line-height: 1;
}

.tabbar__label {
  font-weight: 600;
}

.tabbar__badge {
  position: absolute;
  top: 6px;
  right: 50%;
  transform: translateX(28px);
  font-size: 9px;
  padding: 1px 4px;
  border-radius: 999px;
  background: var(--c-primary-soft);
  color: var(--c-primary);
  white-space: nowrap;
}
</style>
