<script setup lang="ts">
import { computed } from 'vue';
import { COAT_COLOR_META, type CoatColor } from '@catmap/shared';
import { useCatsStore } from '@/stores/cats';

/**
 * 筛选抽屉：状态 + 花色。
 *
 * 为什么状态/花色都是多选：现实中「想找需要救助的猫」和「想找橘猫」
 * 是两种独立诉求，单选会逼用户反复切换；多选后端一次 in 查询就能覆盖。
 */
defineProps<{ open: boolean }>();
const emit = defineEmits<{ (e: 'close'): void }>();

const store = useCatsStore();
const statusOptions = computed(() => store.statusOptions);
const coatOptions = computed(() =>
  Object.entries(COAT_COLOR_META).map(([value, meta]) => ({
    value: value as CoatColor,
    label: meta.label,
    swatch: meta.swatch,
  })),
);
</script>

<template>
  <div v-if="open" class="filter-root">
    <div class="filter-backdrop" @click="emit('close')" />
    <section class="filter-panel" role="dialog" aria-label="筛选">
      <header class="filter-panel__head">
        <h2 class="filter-panel__title">筛选</h2>
        <button type="button" class="filter-panel__close" aria-label="关闭" @click="emit('close')">×</button>
      </header>

      <div class="filter-panel__body">
        <h3 class="filter-group__title">状态</h3>
        <div class="filter-chips">
          <button
            v-for="s in statusOptions"
            :key="s.value"
            type="button"
            class="filter-chip"
            :class="{ 'is-on': store.statuses.includes(s.value) }"
            :style="store.statuses.includes(s.value) ? { borderColor: s.color, color: s.color } : undefined"
            @click="store.toggleStatus(s.value)"
          >
            <span class="filter-chip__dot" :style="{ background: s.color }" />
            {{ s.label }}
          </button>
        </div>

        <h3 class="filter-group__title">花色</h3>
        <div class="filter-chips">
          <button
            v-for="c in coatOptions"
            :key="c.value"
            type="button"
            class="filter-chip"
            :class="{ 'is-on': store.coatColors.includes(c.value) }"
            @click="store.toggleCoat(c.value)"
          >
            <span class="filter-chip__dot" :style="{ background: c.swatch }" />
            {{ c.label }}
          </button>
        </div>
      </div>

      <footer class="filter-panel__foot">
        <button type="button" class="btn btn--ghost" @click="store.resetFilters()">重置</button>
        <button type="button" class="btn btn--primary" @click="emit('close')">
          查看结果{{ store.hasFilters ? `（已选 ${store.statusCount + (store.activeCampus ? 1 : 0)} 项）` : '' }}
        </button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.filter-root {
  position: fixed;
  inset: 0;
  z-index: 60;
}

.filter-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.36);
}

.filter-panel {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  background: var(--c-surface);
  border-radius: 20px 20px 0 0;
  max-height: 82vh;
  display: flex;
  flex-direction: column;
  padding: 8px 16px calc(16px + env(safe-area-inset-bottom, 0px));
  animation: filter-up 180ms ease-out;
}

@keyframes filter-up {
  from {
    transform: translateY(24px);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

.filter-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 0;
}

.filter-panel__title {
  margin: 0;
  font-size: 16px;
}

.filter-panel__close {
  width: 36px;
  height: 36px;
  border: none;
  background: transparent;
  font-size: 22px;
  color: var(--c-text-muted);
  cursor: pointer;
}

.filter-panel__body {
  overflow-y: auto;
  padding-bottom: 8px;
}

.filter-group__title {
  margin: 14px 0 8px;
  font-size: 13px;
  color: var(--c-text-muted);
  font-weight: 600;
}

.filter-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--c-border);
  background: #fff;
  font-size: 13px;
  color: var(--c-text-2);
  cursor: pointer;
}

.filter-chip.is-on {
  background: var(--c-primary-soft);
  border-color: var(--c-primary);
  color: var(--c-primary-dark);
  font-weight: 600;
}

.filter-chip__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.filter-panel__foot {
  display: flex;
  gap: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--c-border);
}

.filter-panel__foot .btn {
  flex: 1;
}
</style>
