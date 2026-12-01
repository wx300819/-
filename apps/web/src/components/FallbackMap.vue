<script setup lang="ts">
import { computed } from 'vue';
import { CAT_STATUS_META, type CatMapPoint } from '@catmap/shared';

/**
 * 没有高德 Key（或高德脚本加载失败）时的兜底「示意地图」。
 *
 * 为什么要有它：演示站/未配 Key 的本地环境里，如果只显示一句「地图不可用」，
 * 整个产品的核心（猫分布）就看不到。这里用纯 CSS 把经纬度按相对位置摆成散点，
 * 不做真实地理投影，也不联网取瓦片 —— 它只是让点位与筛选依然可读、可点。
 */
const props = defineProps<{
  points: CatMapPoint[];
  selectedId: string | null;
}>();

const emit = defineEmits<{
  (e: 'pick', id: string): void;
  (e: 'map-click'): void;
}>();

/**
 * 六校区中心（GCJ-02，与 api 的 seed 一致）。
 * 共享包的 CAMPUS_META 只放文案不放坐标，所以这里单独列一份，仅用于示意图打标签。
 */
const CAMPUS_POINTS = [
  { code: 'MAIN', label: '校本部', lat: 28.1866, lng: 112.9352 },
  { code: 'LUNAN', label: '麓南', lat: 28.1738, lng: 112.9265 },
  { code: 'XIAOXIANG', label: '潇湘', lat: 28.223, lng: 112.938 },
  { code: 'TIANXIN', label: '天心', lat: 28.13, lng: 112.993 },
  { code: 'KAIFU', label: '开福', lat: 28.218, lng: 112.972 },
  { code: 'XINGLIN', label: '杏林', lat: 28.201, lng: 112.956 },
] as const;

/** 没有任何点位时退化到六校区外接矩形，保证校区标签还能显示 */
const DEFAULT_BOUNDS = { minLat: 28.1, maxLat: 28.25, minLng: 112.89, maxLng: 113.03 };

/** 只画这么多点，避免示意图上糊成一团 */
const MAX_DOTS = 200;

interface Dot {
  id: string;
  name: string;
  x: number;
  y: number;
  color: string;
  emoji: string;
}

const bounds = computed(() => {
  const usable = props.points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  if (usable.length === 0) return DEFAULT_BOUNDS;

  const lats = usable.map((p) => p.lat);
  const lngs = usable.map((p) => p.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);

  // 至少留 0.01° 的跨度，否则两三个点是「一个点 + 除零」的退化情况
  const latPad = Math.max((maxLat - minLat) * 0.12, 0.005);
  const lngPad = Math.max((maxLng - minLng) * 0.12, 0.005);

  return {
    minLat: minLat - latPad,
    maxLat: maxLat + latPad,
    minLng: minLng - lngPad,
    maxLng: maxLng + lngPad,
  };
});

/** 经纬度 → 百分比坐标（y 轴反向，因为屏幕上往下 y 变大、纬度往下变小） */
function project(lat: number, lng: number): { x: number; y: number } {
  const b = bounds.value;
  const x = ((lng - b.minLng) / (b.maxLng - b.minLng)) * 100;
  const y = ((b.maxLat - lat) / (b.maxLat - b.minLat)) * 100;
  return { x: clamp(x), y: clamp(y) };
}

function clamp(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.min(94, Math.max(6, value));
}

const dots = computed<Dot[]>(() =>
  props.points.slice(0, MAX_DOTS).map((point) => {
    const meta = CAT_STATUS_META[point.status];
    const { x, y } = project(point.lat, point.lng);
    return { id: point.id, name: point.name ?? '未命名', x, y, color: meta.color, emoji: meta.emoji };
  }),
);

const campusLabels = computed(() =>
  CAMPUS_POINTS.map((campus) => {
    const { x, y } = project(campus.lat, campus.lng);
    return { code: campus.code, label: campus.label, x, y };
  }),
);
</script>

<template>
  <div class="fallback-map" @click.self="emit('map-click')">
    <div class="fallback-map__grid" aria-hidden="true" />

    <span
      v-for="campus in campusLabels"
      :key="campus.code"
      class="fallback-map__campus"
      :style="{ left: campus.x + '%', top: campus.y + '%' }"
    >
      {{ campus.label }}
    </span>

    <button
      v-for="dot in dots"
      :key="dot.id"
      type="button"
      class="fallback-map__dot"
      :class="{ 'is-selected': dot.id === selectedId }"
      :style="{ left: dot.x + '%', top: dot.y + '%', '--dot-color': dot.color }"
      :title="dot.name"
      :aria-label="dot.name"
      @click.stop="emit('pick', dot.id)"
    >
      <span aria-hidden="true">{{ dot.emoji }}</span>
    </button>

    <p class="fallback-map__hint">示意地图 · 按经纬度相对位置摆放，非真实底图</p>
  </div>
</template>

<style scoped>
.fallback-map {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background:
    radial-gradient(circle at 30% 20%, #f8f4ec 0%, #efe9df 55%, #e7e0d5 100%);
}

.fallback-map__grid {
  position: absolute;
  inset: 0;
  background-image:
    repeating-linear-gradient(0deg, rgba(120, 113, 100, 0.08) 0 1px, transparent 1px 56px),
    repeating-linear-gradient(90deg, rgba(120, 113, 100, 0.08) 0 1px, transparent 1px 56px);
}

.fallback-map__campus {
  position: absolute;
  transform: translate(-50%, -50%);
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.72);
  color: var(--c-text-muted);
  font-size: 11px;
  line-height: 1.6;
  white-space: nowrap;
  pointer-events: none;
}

.fallback-map__dot {
  position: absolute;
  transform: translate(-50%, -50%);
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  padding: 0;
  border: 2px solid #fff;
  border-radius: 50%;
  background: var(--dot-color);
  color: #fff;
  font-size: 12px;
  line-height: 1;
  box-shadow: 0 2px 8px rgba(31, 41, 55, 0.28);
  transition: transform 0.15s ease;
}

.fallback-map__dot.is-selected {
  transform: translate(-50%, -50%) scale(1.28);
  box-shadow:
    0 0 0 3px rgba(249, 115, 22, 0.45),
    0 3px 10px rgba(31, 41, 55, 0.3);
}

.fallback-map__hint {
  position: absolute;
  left: 50%;
  bottom: 10px;
  transform: translateX(-50%);
  margin: 0;
  padding: 2px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.82);
  color: var(--c-text-muted);
  font-size: 11px;
  white-space: nowrap;
  pointer-events: none;
}
</style>
