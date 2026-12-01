<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { CAMPUS_META, type CampusCode } from '@catmap/shared';
import CatListCard from '@/components/CatListCard.vue';
import CatSheet from '@/components/CatSheet.vue';
import FilterSheet from '@/components/FilterSheet.vue';
import MapCanvas from '@/components/MapCanvas.vue';
import { shortLinksApi } from '@/api';
import { useAuthStore } from '@/stores/auth';
import { useCatsStore } from '@/stores/cats';
import { useUiStore } from '@/stores/ui';
import type { MapBounds } from '@/lib/amap';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const sharing = ref(false);
const store = useCatsStore();
const ui = useUiStore();

const filterOpen = ref(false);
const mapRef = ref<InstanceType<typeof MapCanvas> | null>(null);
const mapUnavailable = ref('');
const campuses = computed(() => [...CAMPUS_META]);

/** 视野变化很密集（拖动/缩放），250ms 内只发一次请求，避免把后端打满 */
let boundsTimer: number | undefined;
function onBounds(next: MapBounds): void {
  store.setBounds(next);
  window.clearTimeout(boundsTimer);
  boundsTimer = window.setTimeout(() => {
    if (store.mode === 'map') void store.fetchMapPoints();
  }, 250);
}

function onPick(id: string): void {
  store.selectedId = store.selectedId === id ? null : id;
}

function onMapUnavailable(message: string): void {
  mapUnavailable.value = message;
}

async function goList(): Promise<void> {
  await store.setMode('list');
}

async function goMap(): Promise<void> {
  await store.setMode('map');
}

async function onSort(next: 'latest' | 'distance'): Promise<void> {
  const ok = await store.setSort(next);
  if (!ok) ui.error('定位失败，先按「最新」排序（可在浏览器里允许位置权限后重试）');
}

async function onLocate(): Promise<void> {
  try {
    await store.locate();
    if (store.userLocation) ui.success('已定位到你的位置');
  } catch {
    ui.error('定位失败：请检查浏览器的位置权限（需 HTTPS 或 localhost）');
  }
}

/**
 * 分享当前地图视角。
 *
 * 链接里带中心点、缩放与筛选条件，别人打开就是同一个画面 —— 比「你搜一下二食堂」准确得多。
 * 用短链是因为 query 里参数多，群里贴出来会被折成一行省略号，也不好念。
 */
async function shareView(): Promise<void> {
  if (sharing.value) return;
  sharing.value = true;
  try {
    const params = new URLSearchParams({
      lat: store.center.lat.toFixed(6),
      lng: store.center.lng.toFixed(6),
      zoom: String(store.center.zoom),
    });
    if (store.activeCampus) params.set("campus", store.activeCampus);
    if (store.statuses.length) params.set("status", store.statuses.join(","));
    if (store.coatColors.length) params.set("coat", store.coatColors.join(","));
    const link = await shortLinksApi.create({ targetPath: "/?" + params.toString(), title: "地图视角" });
    try {
      await navigator.clipboard.writeText(link.url);
      ui.success("视角链接已复制，发给同学就能打开同一画面");
    } catch {
      ui.info("请手动复制：" + link.url);
    }
  } catch {
    ui.error("生成分享链接失败，请稍后再试");
  } finally {
    sharing.value = false;
  }
}

/**
 * 从档案页点「在地图上查看」跳回来时选中那只猫。
 *
 * 列表模式没有地图，这里只把 id 选上；切回地图后选中态自然还在。
 */
async function focusFromQuery(): Promise<void> {
  const id = typeof route.query.cat === "string" ? route.query.cat : "";
  if (!id) return;
  store.selectedId = id;
  const point = store.points.find((item) => item.id === id);
  if (point && store.mode === "map") mapRef.value?.panTo(point.lat, point.lng, 17);
  // 读一次就把参数清掉，避免用户手动切筛选后又被它拉回去
  const rest = { ...route.query };
  delete rest.cat;
  await router.replace({ name: "home", query: rest });
}

async function changeCampus(code: CampusCode | null): Promise<void> {
  await store.setCampus(code);
}

onMounted(async () => {
  await store.loadCampuses();
  if (store.mode === 'map') await store.fetchMapPoints();
  else await store.fetchList(true);
  await focusFromQuery();
});

onBeforeUnmount(() => {
  window.clearTimeout(boundsTimer);
});
</script>

<template>
  <div class="map-page">
    <header class="map-top">
      <div class="map-top__row">
        <div>
          <p class="map-top__eyebrow">CSU CAMPUS CATS</p>
          <h1 class="map-top__title">流浪猫地图</h1>
        </div>
        <div class="map-top__actions">
          <button
            type="button"
            class="icon-btn"
            :class="{ 'is-on': store.statusCount > 0 }"
            aria-label="筛选"
            @click="filterOpen = true"
          >
            筛选<span v-if="store.statusCount" class="icon-btn__badge">{{ store.statusCount }}</span>
          </button>
          <button type="button" class="icon-btn" :disabled="sharing" aria-label="分享视角" @click="shareView">
            分享
          </button>
          <button
            type="button"
            class="icon-btn"
            :aria-label="store.mode === 'map' ? '切换到列表' : '切换到地图'"
            @click="store.mode === 'map' ? goList() : goMap()"
          >
            {{ store.mode === 'map' ? '列表' : '地图' }}
          </button>
        </div>
      </div>

      <nav class="campus-row" aria-label="校区筛选">
        <button
          type="button"
          class="campus-chip"
          :class="{ 'is-on': store.activeCampus === null }"
          @click="changeCampus(null)"
        >
          全部
        </button>
        <button
          v-for="c in campuses"
          :key="c.code"
          type="button"
          class="campus-chip"
          :class="{ 'is-on': store.activeCampus === c.code }"
          @click="changeCampus(c.code)"
        >
          {{ c.shortName }}
        </button>
      </nav>
    </header>

    <div class="map-body">
      <template v-if="store.mode === 'map'">
        <MapCanvas
          ref="mapRef"
          :points="store.points"
          :center="store.center"
          :selected-id="store.selectedId"
          @bounds="onBounds"
          @pick="onPick"
          @map-click="store.selectedId = null"
          @unavailable="onMapUnavailable"
        />

        <button type="button" class="locate-btn" aria-label="定位到我的位置" @click="onLocate">
          <span v-if="store.locating" class="locate-btn__spinner" aria-hidden="true" />
          <span v-else aria-hidden="true">◎</span>
        </button>

        <p v-if="store.truncated" class="map-hint">
          当前视野内猫太多，只显示了最近的 500 只，放大或筛选后再看
        </p>
        <p v-else-if="!store.loading && store.points.length === 0 && !store.loadError" class="map-hint">
          这片区域还没有猫的档案，拖到校区中心看看
        </p>
        <p v-else-if="store.loadError" class="map-hint map-hint--error">{{ store.loadError }}</p>

        <CatSheet
          v-if="store.selectedPoint"
          :cat="store.selectedPoint"
          @close="store.selectedId = null"
        />
      </template>

      <div v-else class="list-panel">
        <div class="list-bar">
          <button
            type="button"
            class="list-sort"
            :class="{ 'is-on': store.sort === 'latest' }"
            @click="onSort('latest')"
          >
            最新
          </button>
          <button
            type="button"
            class="list-sort"
            :class="{ 'is-on': store.sort === 'distance' }"
            @click="onSort('distance')"
          >
            离我最近
          </button>
          <span class="list-count">共 {{ store.total }} 只</span>
        </div>

        <p v-if="store.sort === 'distance' && !store.userLocation" class="list-note">
          还没定位，暂按校区中心计算距离
          <button type="button" class="link-btn" @click="onLocate">用我的位置</button>
        </p>

        <div class="list-scroll">
          <template v-if="store.loading && store.listItems.length === 0">
            <p class="list-empty">加载中…</p>
          </template>
          <template v-else-if="store.loadError">
            <p class="list-empty">{{ store.loadError }}</p>
            <button type="button" class="btn btn--ghost" @click="store.fetchList(true)">重试</button>
          </template>
          <template v-else-if="store.listItems.length === 0">
            <p class="list-empty">
              这里还没有猫的档案
              <template v-if="store.hasFilters">（已应用筛选条件）</template>
            </p>
            <button v-if="store.hasFilters" type="button" class="btn btn--ghost" @click="store.resetFilters()">
              清除筛选
            </button>
          </template>
          <template v-else>
            <CatListCard v-for="cat in store.listItems" :key="cat.id" :cat="cat" />
            <button
              v-if="store.hasMore"
              type="button"
              class="btn btn--ghost load-more"
              :disabled="store.loading"
              @click="store.loadMore()"
            >
              {{ store.loading ? '加载中…' : '加载更多' }}
            </button>
            <p v-else class="list-end">共 {{ store.total }} 只，已经到底了</p>
          </template>
        </div>
      </div>
    </div>

    <FilterSheet :open="filterOpen" @close="filterOpen = false" />

    <p v-if="!auth.isLoggedIn" class="guest-tip">
      现在看到的是模糊位置。登录后可查看精确位置、
      <RouterLink :to="{ name: 'login', query: { redirect: '/' } }">关注猫并上传观测</RouterLink>。
    </p>
  </div>
</template>

<style scoped>
.map-page {
  position: relative;
  display: flex;
  flex-direction: column;
  height: calc(100vh - var(--tabbar-h));
  height: calc(100dvh - var(--tabbar-h));
  overflow: hidden;
}

.map-top {
  flex: 0 0 auto;
  padding: 10px var(--page-pad) 8px;
  background: var(--c-surface);
  border-bottom: 1px solid var(--c-border);
  z-index: 10;
}

.map-top__row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.map-top__eyebrow {
  margin: 0;
  font-size: 10px;
  letter-spacing: 2px;
  color: var(--c-primary);
  font-weight: 700;
}

.map-top__title {
  margin: 2px 0 0;
  font-size: 20px;
  line-height: 1.2;
}

.map-top__actions {
  display: flex;
  gap: 8px;
}

.icon-btn {
  position: relative;
  min-height: 34px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--c-border);
  background: #fff;
  font-size: 13px;
  color: var(--c-text-2);
  cursor: pointer;
}

.icon-btn.is-on {
  border-color: var(--c-primary);
  color: var(--c-primary-dark);
  background: var(--c-primary-soft);
}

.icon-btn__badge {
  position: absolute;
  top: -6px;
  right: -4px;
  min-width: 16px;
  height: 16px;
  border-radius: 999px;
  background: var(--c-primary);
  color: #fff;
  font-size: 10px;
  line-height: 16px;
  text-align: center;
  padding: 0 4px;
}

.campus-row {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  margin-top: 10px;
  padding-bottom: 2px;
  scrollbar-width: none;
}

.campus-row::-webkit-scrollbar {
  display: none;
}

.campus-chip {
  flex: 0 0 auto;
  min-height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--c-border);
  background: #fff;
  font-size: 13px;
  color: var(--c-text-2);
  cursor: pointer;
  white-space: nowrap;
}

.campus-chip.is-on {
  background: var(--c-text);
  border-color: var(--c-text);
  color: #fff;
}

.map-body {
  position: relative;
  flex: 1;
  min-height: 0;
}

.locate-btn {
  position: absolute;
  right: 14px;
  bottom: 96px;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: none;
  background: var(--c-surface);
  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.18);
  font-size: 20px;
  color: var(--c-text-2);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.locate-btn__spinner {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 2px solid var(--c-border);
  border-top-color: var(--c-primary);
  animation: spin 700ms linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.map-hint {
  position: absolute;
  left: 14px;
  right: 70px;
  bottom: 20px;
  margin: 0;
  padding: 8px 12px;
  border-radius: 10px;
  background: rgba(31, 41, 55, 0.82);
  color: #fff;
  font-size: 12px;
  line-height: 1.5;
}

.map-hint--error {
  background: rgba(220, 38, 38, 0.9);
}

.list-panel {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  background: var(--c-bg);
}

.list-bar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px var(--page-pad);
  background: var(--c-surface);
  border-bottom: 1px solid var(--c-border);
}

.list-sort {
  min-height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--c-border);
  background: #fff;
  font-size: 13px;
  color: var(--c-text-2);
  cursor: pointer;
}

.list-sort.is-on {
  background: var(--c-primary-soft);
  border-color: var(--c-primary);
  color: var(--c-primary-dark);
  font-weight: 600;
}

.list-count {
  margin-left: auto;
  font-size: 12px;
  color: var(--c-text-muted);
}

.list-note {
  margin: 8px var(--page-pad) 0;
  font-size: 12px;
  color: var(--c-text-muted);
}

.link-btn {
  border: none;
  background: transparent;
  color: var(--c-primary-dark);
  font-size: 12px;
  text-decoration: underline;
  cursor: pointer;
  padding: 0;
}

.list-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 10px var(--page-pad) 24px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.list-empty {
  margin: 32px 0 12px;
  text-align: center;
  font-size: 13px;
  color: var(--c-text-muted);
}

.list-end {
  margin: 12px 0 0;
  text-align: center;
  font-size: 12px;
  color: var(--c-text-muted);
}

.load-more {
  margin-top: 4px;
}

.guest-tip {
  flex: 0 0 auto;
  margin: 0;
  padding: 8px var(--page-pad) calc(8px + env(safe-area-inset-bottom, 0px));
  background: var(--c-surface);
  border-top: 1px solid var(--c-border);
  font-size: 11px;
  line-height: 1.5;
  color: var(--c-text-muted);
  text-align: center;
}

.guest-tip a {
  color: var(--c-primary-dark);
}
</style>
