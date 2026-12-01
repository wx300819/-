<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { CAT_STATUS_META, type CatMapPoint } from '@catmap/shared';
import {
  AmapUnavailableError,
  amapKeyHint,
  getAmap,
  loadAmap,
  readBounds,
  type AMapApi,
  type MapBounds,
} from '@/lib/amap';

/**
 * 高德地图画布。
 *
 * 只负责「把点画出来 + 报告视野变化」，不做任何请求 —— 数据由父组件（MapView）拉，
 * 这样地图组件可以独立测试，也不会出现两个地方同时发请求的竞态。
 */
const props = defineProps<{
  points: CatMapPoint[];
  center: { lat: number; lng: number; zoom: number };
  selectedId: string | null;
}>();

const emit = defineEmits<{
  (e: 'bounds', bounds: MapBounds): void;
  (e: 'pick', id: string): void;
  (e: 'map-click'): void;
  (e: 'unavailable', message: string): void;
  (e: 'ready'): void;
}>();

const container = ref<HTMLDivElement | null>(null);
const ready = ref(false);
const failure = ref('');

let amap: AMapApi = null;
let map: AMapApi = null;
let markers: AMapApi[] = [];

/** 标记的 DOM：一个带状态色的圆点 + 图标，选中时放大 */
function buildMarkerContent(point: CatMapPoint): HTMLElement {
  const meta = CAT_STATUS_META[point.status];
  const el = document.createElement('div');
  el.className = 'cat-marker';
  el.style.setProperty('--marker-color', meta.color);
  el.innerHTML = `<span class="cat-marker__emoji">${meta.emoji}</span>`;
  el.dataset.catId = point.id;
  if (point.id === props.selectedId) el.classList.add('is-selected');
  return el;
}

function renderMarkers(): void {
  if (!map || !amap) return;
  markers.forEach((m) => map.remove(m));
  markers = [];

  for (const point of props.points) {
    const marker = new amap.Marker({
      position: [point.lng, point.lat],
      content: buildMarkerContent(point),
      anchor: 'bottom-center',
      // 让同一个点的多个 marker 有稳定层级，选中态才能浮到最上面
      zIndex: point.id === props.selectedId ? 200 : 100,
      title: point.name ?? '未命名的猫',
    });
    marker.on('click', () => emit('pick', point.id));
    map.add(marker);
    markers.push(marker);
  }
}

function emitBounds(): void {
  if (!map) return;
  const bounds = readBounds(map.getBounds());
  if (bounds) emit('bounds', bounds);
}

function initMap(api: AMapApi): void {
  if (!container.value) return;
  amap = api;
  map = new api.Map(container.value, {
    zoom: props.center.zoom,
    center: [props.center.lng, props.center.lat],
    // 校园场景不需要 3D 与路况，关掉省流量
    viewMode: '2D',
    resizeEnable: true,
    showLabel: true,
  });
  map.addControl?.(new api.Scale());

  map.on('moveend', emitBounds);
  map.on('zoomend', emitBounds);
  map.on('click', () => emit('map-click'));

  ready.value = true;
  renderMarkers();
  emit('ready');
  emitBounds();
}

onMounted(async () => {
  try {
    initMap(await loadAmap());
  } catch (err) {
    failure.value =
      err instanceof AmapUnavailableError && err.reason === 'MISSING_KEY'
        ? amapKeyHint()
        : err instanceof Error
          ? err.message
          : '地图加载失败';
    emit('unavailable', failure.value);
  }
});

onBeforeUnmount(() => {
  markers.forEach((m) => map?.remove(m));
  markers = [];
  map?.destroy?.();
  map = null;
  amap = null;
  ready.value = false;
});

watch(
  () => props.points,
  () => renderMarkers(),
  { deep: false },
);

watch(
  () => props.selectedId,
  () => renderMarkers(),
);

watch(
  () => props.center,
  (next) => {
    if (!map) return;
    map.setZoomAndCenter(next.zoom, [next.lng, next.lat]);
  },
  { deep: true },
);

/** 父组件可以调用它把地图恢复到某个点（"在地图上查看"用） */
function panTo(lat: number, lng: number, zoom = 16): void {
  map?.setZoomAndCenter(zoom, [lng, lat]);
}

defineExpose({ panTo, getAmap, getMap: () => map });
</script>

<template>
  <div class="map-canvas">
    <div ref="container" class="map-canvas__el" />

    <div v-if="failure" class="map-fallback">
      <p class="map-fallback__title">地图暂时不可用</p>
      <p class="map-fallback__text">{{ failure }}</p>
      <p class="map-fallback__text">
        你仍然可以用「列表视图」浏览所有猫，地图上的点位信息不受影响。
      </p>
    </div>
  </div>
</template>

<style scoped>
.map-canvas {
  position: relative;
  width: 100%;
  height: 100%;
  background: #e8e6e1;
}

.map-canvas__el {
  width: 100%;
  height: 100%;
}

.map-fallback {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 8px;
  padding: 24px;
  background: linear-gradient(160deg, #fdf6ec 0%, #f2ede4 100%);
  text-align: left;
}

.map-fallback__title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: var(--c-text);
}

.map-fallback__text {
  margin: 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--c-text-2);
}
</style>
