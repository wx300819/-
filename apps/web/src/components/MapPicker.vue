<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { DEFAULT_MAP_VIEW } from '@catmap/shared';
import {
  AmapUnavailableError,
  hasAmapKey,
  loadAmap,
  loadAmapPlugins,
} from '../lib/amap';

/**
 * 选点组件：在地图上点一下、或者点「用当前位置」，就能拿到经纬度。
 *
 * 不用高德自带的「拖拽选点」控件：那个控件有一整套自己的 UI 文案与样式，
 * 在移动端会和我们的浮层打架；自己画一个 pin 更好控制。
 */

const props = withDefaults(
  defineProps<{
    modelValue: { lat: number; lng: number } | null;
    center?: { lat: number; lng: number };
  }>(),
  { center: () => ({ lat: DEFAULT_MAP_VIEW.lat, lng: DEFAULT_MAP_VIEW.lng }) },
);

const emit = defineEmits<{
  (event: 'update:modelValue', value: { lat: number; lng: number }): void;
}>();

const containerId = 'map-picker';
const failed = ref(false);
const locating = ref(false);
const statusText = ref('在地图上点一下，选中位置');

let map: any = null;
let marker: any = null;
let amap: any = null;

function pinContent(): string {
  return '<div class="pick-pin"></div>';
}

function place(lat: number, lng: number, pan: boolean): void {
  emit('update:modelValue', { lat, lng });
  if (!map || !amap) return;
  if (!marker) {
    marker = new amap.Marker({
      position: [lng, lat],
      content: pinContent(),
      anchor: 'bottom-center',
      zIndex: 120,
    });
    map.add(marker);
  } else {
    marker.setPosition([lng, lat]);
  }
  if (pan) map.setCenter([lng, lat]);
  statusText.value = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

async function locate(): Promise<void> {
  if (!map || !amap) return;
  locating.value = true;
  try {
    await loadAmapPlugins(['AMap.Geolocation']);
  } catch {
    locating.value = false;
    statusText.value = '定位插件加载失败，请手动点选位置';
    return;
  }
  if (!map || !amap) return;
  const geolocation = new amap.Geolocation({
    enableHighAccuracy: true,
    timeout: 10000,
    panToLocation: false,
    zoomToAccuracy: false,
  });
  geolocation.getCurrentPosition((status: string, result: any) => {
    locating.value = false;
    if (status !== 'complete' || !result?.position) {
      statusText.value = '定位失败：请允许位置权限（需 HTTPS 或 localhost），或直接手动点选';
      return;
    }
    place(result.position.lat, result.position.lng, true);
  });
}

onMounted(async () => {
  if (!hasAmapKey()) {
    failed.value = true;
    statusText.value = '未配置地图 Key，请手动填写经纬度（或在 .env.local 里配置 VITE_AMAP_KEY）';
    return;
  }
  try {
    amap = await loadAmap();
    map = new amap.Map(containerId, {
      zoom: 15,
      center: [props.center.lng, props.center.lat],
      resizeEnable: true,
    });
    map.on('click', (event: any) => {
      const lng = Number(event?.lnglat?.getLng?.() ?? event?.lnglat?.lng);
      const lat = Number(event?.lnglat?.getLat?.() ?? event?.lnglat?.lat);
      if (Number.isFinite(lat) && Number.isFinite(lng)) place(lat, lng, false);
    });
    if (props.modelValue) place(props.modelValue.lat, props.modelValue.lng, true);
  } catch (error) {
    failed.value = true;
    statusText.value =
      error instanceof AmapUnavailableError
        ? '地图加载失败，请手动填写经纬度'
        : '地图加载失败，请手动填写经纬度';
  }
});

// 父组件把点换了（比如恢复草稿），地图上的 pin 要跟着动
watch(
  () => props.modelValue,
  (value) => {
    if (value && map) place(value.lat, value.lng, false);
  },
);

onBeforeUnmount(() => {
  if (map) {
    map.destroy();
    map = null;
    marker = null;
  }
});
</script>

<template>
  <div class="map-picker">
    <div v-if="!failed" :id="containerId" class="map-picker__canvas" />
    <div v-else class="map-picker__fallback">
      <p>地图不可用，可以直接填写经纬度（高德/腾讯地图长按可复制坐标）。</p>
    </div>

    <div class="map-picker__bar">
      <span class="map-picker__status">{{ statusText }}</span>
      <button v-if="!failed" type="button" class="btn btn--ghost btn--sm" :disabled="locating" @click="locate">
        {{ locating ? '定位中…' : '用当前位置' }}
      </button>
    </div>

    <div class="map-picker__manual">
      <label>
        <span>纬度</span>
        <input
          :value="modelValue?.lat ?? ''"
          type="number"
          inputmode="decimal"
          step="0.000001"
          placeholder="28.186600"
          @input="
            (event) => {
              const lat = Number((event.target as HTMLInputElement).value);
              const lng = modelValue?.lng ?? props.center.lng;
              if (Number.isFinite(lat)) emit('update:modelValue', { lat, lng });
            }
          "
        />
      </label>
      <label>
        <span>经度</span>
        <input
          :value="modelValue?.lng ?? ''"
          type="number"
          inputmode="decimal"
          step="0.000001"
          placeholder="112.935200"
          @input="
            (event) => {
              const lng = Number((event.target as HTMLInputElement).value);
              const lat = modelValue?.lat ?? props.center.lat;
              if (Number.isFinite(lng)) emit('update:modelValue', { lat, lng });
            }
          "
        />
      </label>
    </div>
  </div>
</template>

<style scoped>
.map-picker {
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--c-surface);
}
.map-picker__canvas {
  width: 100%;
  height: 240px;
}
.map-picker__fallback {
  padding: 24px 16px;
  font-size: 13px;
  color: var(--c-text-muted);
  text-align: center;
}
.map-picker__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border-top: 1px solid var(--c-border);
}
.map-picker__status {
  font-size: 12px;
  color: var(--c-text-muted);
  line-height: 1.4;
}
.map-picker__manual {
  display: flex;
  gap: 10px;
  padding: 0 12px 12px;
}
.map-picker__manual label {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--c-text-muted);
}
.map-picker__manual input {
  height: 38px;
  padding: 0 10px;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
  font-size: 14px;
  color: var(--c-text);
  background: var(--c-bg);
}
.btn--sm {
  height: 32px;
  padding: 0 12px;
  font-size: 13px;
}
</style>
