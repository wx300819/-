<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import AppTabBar from '@/components/AppTabBar.vue';
import ToastHost from '@/components/ToastHost.vue';

const demoMode = import.meta.env.VITE_DEMO_MODE === '1';

const route = useRoute();
const showTabBar = computed(() => route.meta.tabBar === true);
</script>

<template>
  <div class="app-root">
    <p v-if="demoMode" class="demo-ribbon">
      演示数据 · 不需要服务器，交互只保存在当前页面
    </p>

    <main class="app-main" :class="{ 'has-tabbar': showTabBar }">
      <RouterView v-slot="{ Component }">
        <component :is="Component" />
      </RouterView>
    </main>

    <AppTabBar v-if="showTabBar" />
    <ToastHost />
  </div>
</template>

<style scoped>
.demo-ribbon {
  margin: 0;
  padding: 6px 12px;
  font-size: 12px;
  line-height: 1.5;
  text-align: center;
  color: #7c2d12;
  background: #fde8d7;
  border-bottom: 1px solid #f7c9a8;
}

.app-root {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  background: var(--c-bg);
}

.app-main {
  flex: 1;
  display: flex;
  flex-direction: column;
}

/* 底部 tabbar 高度 + 安全区，避免内容被挡住 */
.has-tabbar {
  padding-bottom: calc(var(--tabbar-h) + env(safe-area-inset-bottom, 0px));
}
</style>
