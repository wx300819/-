<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import {
  CAT_STATUS_META,
  COAT_COLOR_META,
  SEX_META,
  type CatMapPoint,
} from '@catmap/shared';
import { formatDistance, formatRelative } from '@/utils/format';

const props = defineProps<{ cat: CatMapPoint }>();
defineEmits<{ (e: 'close'): void }>();

const statusMeta = computed(() => CAT_STATUS_META[props.cat.status]);
const coatMeta = computed(() => COAT_COLOR_META[props.cat.coatColor]);
const sexMeta = computed(() => SEX_META[props.cat.sex]);
</script>

<template>
  <section class="cat-sheet" role="dialog" aria-label="猫的简要信息">
    <button type="button" class="cat-sheet__close" aria-label="关闭" @click="$emit('close')">×</button>

    <div class="cat-sheet__body">
      <div class="cat-sheet__media">
        <img v-if="cat.coverUrl" :src="cat.coverUrl" :alt="cat.name ?? '猫的照片'" loading="lazy" />
        <div v-else class="cat-sheet__placeholder" :style="{ background: coatMeta.swatch }">
          {{ statusMeta.emoji }}
        </div>
      </div>

      <div class="cat-sheet__info">
        <div class="cat-sheet__title-row">
          <h2 class="cat-sheet__name">{{ cat.name || '未命名的猫' }}</h2>
          <span class="cat-sheet__status" :style="{ color: statusMeta.color, background: statusMeta.bg }">
            {{ statusMeta.label }}
          </span>
        </div>

        <p class="cat-sheet__meta">
          {{ cat.campusName }} · {{ coatMeta.label }} · {{ sexMeta.label }}
          <template v-if="cat.earTip"> · 有耳标</template>
          <template v-else-if="cat.neutered"> · 已绝育</template>
        </p>

        <p class="cat-sheet__meta cat-sheet__meta--muted">
          最近一次观测 {{ formatRelative(cat.lastSeenAt) }} · 共 {{ cat.sightingCount }} 次观测
        </p>

        <p v-if="cat.locationFuzzy" class="cat-sheet__fuzzy">
          位置已模糊（约 100 米）：登录后可查看精确位置
        </p>

        <div class="cat-sheet__actions">
          <RouterLink :to="`/cats/${cat.id}`" class="btn btn--primary cat-sheet__btn">
            查看档案
          </RouterLink>
          <span v-if="cat.distanceM !== null" class="cat-sheet__distance">
            距你 {{ formatDistance(cat.distanceM) }}
          </span>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.cat-sheet {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 12px;
  z-index: 20;
  background: var(--c-surface);
  border-radius: var(--radius-lg);
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.22);
  padding: 12px;
  animation: sheet-up 160ms ease-out;
}

@keyframes sheet-up {
  from {
    transform: translateY(12px);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

.cat-sheet__close {
  position: absolute;
  top: 6px;
  right: 8px;
  width: 32px;
  height: 32px;
  border: none;
  background: transparent;
  font-size: 22px;
  line-height: 1;
  color: var(--c-text-muted);
  cursor: pointer;
}

.cat-sheet__body {
  display: flex;
  gap: 12px;
}

.cat-sheet__media {
  width: 84px;
  height: 84px;
  flex: 0 0 84px;
  border-radius: var(--radius-md);
  overflow: hidden;
  background: #eee;
}

.cat-sheet__media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.cat-sheet__placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 28px;
}

.cat-sheet__info {
  flex: 1;
  min-width: 0;
}

.cat-sheet__title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-right: 26px;
}

.cat-sheet__name {
  margin: 0;
  font-size: 17px;
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cat-sheet__status {
  flex: 0 0 auto;
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  font-weight: 600;
}

.cat-sheet__meta {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--c-text-2);
}

.cat-sheet__meta--muted {
  color: var(--c-text-muted);
}

.cat-sheet__fuzzy {
  margin: 6px 0 0;
  font-size: 11px;
  color: var(--c-primary-dark);
  background: var(--c-primary-soft);
  display: inline-block;
  padding: 2px 8px;
  border-radius: 6px;
}

.cat-sheet__actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
}

.cat-sheet__btn {
  width: auto;
  padding: 0 16px;
  min-height: 38px;
  font-size: 13px;
  text-decoration: none;
}

.cat-sheet__distance {
  font-size: 12px;
  color: var(--c-text-muted);
}
</style>
