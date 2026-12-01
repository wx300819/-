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

const statusMeta = computed(() => CAT_STATUS_META[props.cat.status]);
const coatMeta = computed(() => COAT_COLOR_META[props.cat.coatColor]);
const sexMeta = computed(() => SEX_META[props.cat.sex]);
</script>

<template>
  <RouterLink :to="`/cats/${cat.id}`" class="cat-card">
    <div class="cat-card__media">
      <img v-if="cat.coverUrl" :src="cat.coverUrl" :alt="cat.name ?? '猫的照片'" loading="lazy" />
      <div v-else class="cat-card__placeholder" :style="{ background: coatMeta.swatch }">
        {{ statusMeta.emoji }}
      </div>
    </div>

    <div class="cat-card__body">
      <div class="cat-card__title-row">
        <h3 class="cat-card__name">{{ cat.name || '未命名的猫' }}</h3>
        <span class="cat-card__status" :style="{ color: statusMeta.color, background: statusMeta.bg }">
          {{ statusMeta.label }}
        </span>
      </div>

      <p class="cat-card__meta">
        {{ cat.campusName }} · {{ coatMeta.label }} · {{ sexMeta.label }}
      </p>

      <p class="cat-card__meta cat-card__meta--muted">
        最近 {{ formatRelative(cat.lastSeenAt) }}
        <template v-if="cat.distanceM !== null"> · 距你 {{ formatDistance(cat.distanceM) }}</template>
      </p>
    </div>
  </RouterLink>
</template>

<style scoped>
.cat-card {
  display: flex;
  gap: 12px;
  padding: 10px;
  background: var(--c-surface);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-card);
  text-decoration: none;
  color: inherit;
}

.cat-card__media {
  width: 72px;
  height: 72px;
  flex: 0 0 72px;
  border-radius: 10px;
  overflow: hidden;
  background: #eee;
}

.cat-card__media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.cat-card__placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 26px;
}

.cat-card__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 4px;
}

.cat-card__title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.cat-card__name {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cat-card__status {
  flex: 0 0 auto;
  font-size: 10px;
  padding: 1px 7px;
  border-radius: 999px;
  font-weight: 600;
}

.cat-card__meta {
  margin: 0;
  font-size: 12px;
  color: var(--c-text-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cat-card__meta--muted {
  color: var(--c-text-muted);
}
</style>
