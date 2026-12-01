import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import {
  CAT_STATUS_META,
  DEFAULT_MAP_VIEW,
  LIMITS,
  type CatMapPoint,
  type CatStatus,
  type CampusCode,
  type CampusDto,
  type CoatColor,
} from '@catmap/shared';
import { campusesApi, catsApi, type CatMapParams } from '@/api';
import { WebApiError } from '@/api/http';
import type { MapBounds } from '@/lib/amap';

export type ViewMode = 'map' | 'list';
export type ListSort = 'latest' | 'distance';

export interface MapCenter {
  lat: number;
  lng: number;
  zoom: number;
}

/**
 * 地图页的状态中枢。
 *
 * 关键取舍：筛选条件、校区、视野框都放在 store 里而不是组件内部，
 * 因为「切到列表再切回地图」不能丢掉用户当前的筛选与视野，
 * 而且分享链接（R6）也需要能把这些状态序列化进 URL。
 */
export const useCatsStore = defineStore('cats', () => {
  // ---- 校区 ----
  const campuses = ref<CampusDto[]>([]);
  const campusesLoaded = ref(false);
  const activeCampus = ref<CampusCode | null>(null);

  // ---- 筛选 ----
  const statuses = ref<CatStatus[]>([]);
  const coatColors = ref<CoatColor[]>([]);
  const sort = ref<ListSort>('latest');

  // ---- 视图 ----
  const mode = ref<ViewMode>('map');
  const center = ref<MapCenter>({ ...DEFAULT_MAP_VIEW, zoom: 14 });
  const bounds = ref<MapBounds | null>(null);
  /** 用户当前定位（用于距离排序；未授权时为 null） */
  const userLocation = ref<{ lat: number; lng: number } | null>(null);
  const locating = ref(false);

  // ---- 数据 ----
  const points = ref<CatMapPoint[]>([]);
  const listItems = ref<CatMapPoint[]>([]);
  const truncated = ref(false);
  const page = ref(1);
  const total = ref(0);
  const hasMore = ref(false);
  const loading = ref(false);
  const loadError = ref('');
  const selectedId = ref<string | null>(null);

  const selectedPoint = computed(
    () => points.value.find((p) => p.id === selectedId.value) ?? listItems.value.find((p) => p.id === selectedId.value) ?? null,
  );
  const statusCount = computed(() => statuses.value.length + coatColors.value.length);
  const hasFilters = computed(() => statusCount.value > 0 || activeCampus.value !== null);

  async function loadCampuses(): Promise<void> {
    if (campusesLoaded.value) return;
    try {
      campuses.value = await campusesApi.list();
      campusesLoaded.value = true;
      // 首次进入用第一个校区（校本部）作为默认视角，比长沙市区全景更接近用户意图
      const first = campuses.value[0];
      if (first && !activeCampus.value) {
        center.value = { lat: first.centerLat, lng: first.centerLng, zoom: first.defaultZoom };
      }
    } catch {
      campuses.value = [];
    }
  }

  function currentParams(): CatMapParams {
    const campus = activeCampus.value ? campuses.value.find((c) => c.code === activeCampus.value) : undefined;
    return {
      campusCode: activeCampus.value ?? undefined,
      status: statuses.value.length ? statuses.value : undefined,
      coatColor: coatColors.value.length ? coatColors.value : undefined,
      // 地图模式用视野框；列表模式用校区（没选校区时用定位点附近的框）
      bbox: mode.value === 'map' ? (bounds.value ?? undefined) : undefined,
      lat: userLocation.value?.lat ?? campus?.centerLat,
      lng: userLocation.value?.lng ?? campus?.centerLng,
    };
  }

  async function fetchMapPoints(): Promise<void> {
    loading.value = true;
    loadError.value = '';
    try {
      const result = await catsApi.map(currentParams());
      points.value = result.items;
      truncated.value = result.truncated;
      total.value = result.items.length;
    } catch (err) {
      points.value = [];
      loadError.value = err instanceof WebApiError ? err.message : '加载失败，请稍后重试';
    } finally {
      loading.value = false;
    }
  }

  async function fetchList(reset = true): Promise<void> {
    if (reset) {
      page.value = 1;
      listItems.value = [];
    }
    loading.value = true;
    loadError.value = '';
    try {
      const result = await catsApi.list({
        ...currentParams(),
        sort: sort.value,
        page: page.value,
        pageSize: LIMITS.pageSizeDefault,
      });
      listItems.value = reset ? result.items : [...listItems.value, ...result.items];
      total.value = result.total;
      hasMore.value = result.hasMore;
      // 视图模式切换后保留选中项
      if (selectedId.value && !points.value.some((p) => p.id === selectedId.value)) {
        points.value = reset ? result.items : [...points.value, ...result.items];
      }
    } catch (err) {
      loadError.value = err instanceof WebApiError ? err.message : '加载失败，请稍后重试';
    } finally {
      loading.value = false;
    }
  }

  async function loadMore(): Promise<void> {
    if (loading.value || !hasMore.value) return;
    page.value += 1;
    await fetchList(false);
  }

  async function refresh(): Promise<void> {
    if (mode.value === 'map') await fetchMapPoints();
    else await fetchList(true);
  }

  async function setMode(next: ViewMode): Promise<void> {
    if (mode.value === next) return;
    mode.value = next;
    selectedId.value = null;
    if (next === 'list') await fetchList(true);
    else await fetchMapPoints();
  }

  async function setCampus(code: CampusCode | null): Promise<void> {
    activeCampus.value = activeCampus.value === code ? null : code;
    selectedId.value = null;
    if (activeCampus.value) {
      const campus = campuses.value.find((c) => c.code === activeCampus.value);
      if (campus) {
        center.value = { lat: campus.centerLat, lng: campus.centerLng, zoom: campus.defaultZoom };
        // 校区切换后旧视野框已失效，置空避免用上一个片区的框去筛新校区
        bounds.value = null;
      }
    }
    await refresh();
  }

  function toggleStatus(status: CatStatus): void {
    statuses.value = statuses.value.includes(status)
      ? statuses.value.filter((s) => s !== status)
      : [...statuses.value, status];
  }

  function toggleCoat(color: CoatColor): void {
    coatColors.value = coatColors.value.includes(color)
      ? coatColors.value.filter((c) => c !== color)
      : [...coatColors.value, color];
  }

  async function resetFilters(): Promise<void> {
    statuses.value = [];
    coatColors.value = [];
    activeCampus.value = null;
    await refresh();
  }

  /**
   * 切换排序。按距离排序需要坐标，没定位也没选校区时先尝试定位；
   * 定位失败就退回「最新」，由调用方提示用户（返回值 false）。
   */
  async function setSort(next: ListSort): Promise<boolean> {
    if (sort.value === next) return true;
    sort.value = next;
    if (next === 'distance' && !userLocation.value && !activeCampus.value) {
      try {
        await locate();
      } catch {
        sort.value = 'latest';
        if (mode.value === 'list') await fetchList(true);
        return false;
      }
      return true;
    }
    if (mode.value === 'list') await fetchList(true);
    return true;
  }

  /** 高德定位失败（用户拒绝授权/非 HTTPS）时退化为「回到默认校区」 */
  async function locate(): Promise<void> {
    locating.value = true;
    try {
      // 定位插件按需加载：URL 里带 plugin= 会让底图不渲染，所以改走这里
      const amap = await import('@/lib/amap').then(async (m) => {
        const api = await m.loadAmap();
        await m.loadAmapPlugins(['AMap.Geolocation']);
        return api;
      });
      const result = await new Promise<{ lat: number; lng: number }>((resolve, reject) => {
        const geo = new amap.Geolocation({
          enableHighAccuracy: true,
          timeout: 10000,
          // 定位后不自动改视野，由我们决定
          panToLocation: false,
          zoomToAccuracy: false,
        });
        geo.getCurrentPosition((status: string, res: { position?: { lat: number; lng: number } }) => {
          if (status === 'complete' && res.position) resolve({ lat: res.position.lat, lng: res.position.lng });
          else reject(new Error('定位失败'));
        });
      });
      userLocation.value = result;
      center.value = { lat: result.lat, lng: result.lng, zoom: 16 };
      bounds.value = null;
      await refresh();
    } finally {
      locating.value = false;
    }
  }

  function setBounds(next: MapBounds): void {
    bounds.value = next;
  }

  /** 状态筛选用的展示数据（模板里循环渲染，避免在模板里拼对象） */
  const statusOptions = computed(() =>
    Object.entries(CAT_STATUS_META).map(([value, meta]) => ({
      value: value as CatStatus,
      label: meta.label,
      description: meta.description,
      color: meta.color,
    })),
  );

  return {
    campuses,
    activeCampus,
    statuses,
    coatColors,
    sort,
    mode,
    center,
    bounds,
    userLocation,
    locating,
    points,
    listItems,
    truncated,
    page,
    total,
    hasMore,
    loading,
    loadError,
    selectedId,
    selectedPoint,
    statusCount,
    hasFilters,
    statusOptions,
    loadCampuses,
    fetchMapPoints,
    fetchList,
    loadMore,
    refresh,
    setMode,
    setCampus,
    toggleStatus,
    toggleCoat,
    resetFilters,
    setSort,
    locate,
    setBounds,
  };
});
