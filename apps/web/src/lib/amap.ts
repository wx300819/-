/**
 * 高德地图 JS API 的加载器。
 *
 * 为什么要自己写一个而不是在 index.html 里塞 <script>：
 *  1. 没有 Key 的时候页面仍然要能用（列表视图 + 提示），不能白屏；
 *  2. 地图是首页之外才需要的重资源，动态加载能少拖慢首屏；
 *  3. 安全密钥（2021-12 之后申请的 Key 必须配）要在脚本执行**前**写入 window。
 *
 * 类型说明：高德官方没有维护 TS 类型包，这里用 `AMapApi`（any）按需断言，
 * 只在本文件的边界内放宽类型，调用方拿到的都是我们包出来的强类型函数。
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

export type AMapApi = any;

/** 视野框：西南角 + 东北角 */
export interface MapBounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export type AmapFailureReason = 'MISSING_KEY' | 'LOAD_FAILED' | 'TIMEOUT';

export class AmapUnavailableError extends Error {
  readonly reason: AmapFailureReason;

  constructor(reason: AmapFailureReason, message: string) {
    super(message);
    this.name = 'AmapUnavailableError';
    this.reason = reason;
  }
}

const SCRIPT_ID = 'amap-jsapi-script';
const LOAD_TIMEOUT_MS = 15000;

declare global {
  interface Window {
    AMap?: AMapApi;
    _AMapSecurityConfig?: { securityJsCode: string };
  }
}

let loading: Promise<AMapApi> | null = null;

/** 是否配置了 Key（用于前端提前给出"未配置"提示，而不是等脚本失败） */
export function hasAmapKey(): boolean {
  return Boolean(import.meta.env.VITE_AMAP_KEY);
}

export function amapKeyHint(): string {
  // 演示站是静态托管，没有 .env.local 可改，提示要指向「仓库 Secrets」而不是本地文件
  if (import.meta.env.VITE_DEMO_MODE === '1') {
    return '这个演示站没有配置高德 Key，所以用示意地图展示点位。'
      + '想看到真实地图：在仓库 Settings → Secrets 里加 VITE_AMAP_KEY 与 VITE_AMAP_SECURITY_CODE，再重跑一次 Pages 工作流。';
  }
  return '未配置高德地图 Key：在 apps/web/.env.local 里填写 VITE_AMAP_KEY（以及 VITE_AMAP_SECURITY_CODE）后重启 dev server。';
}

/** 加载成功后的实例（同步取用，避免每次组件都 await） */
export function getAmap(): AMapApi | null {
  return window.AMap ?? null;
}

/**
 * 加载高德 JS API（幂等：多个组件同时调用只会插一次 script）。
 * 插件不在这里声明：见下面 script.src 处的注释，带 plugin= 参数会让底图不渲染。
 * 需要插件时调用 loadAmapPlugins(['AMap.Geolocation'])。
 */
export function loadAmap(): Promise<AMapApi> {
  if (window.AMap) return Promise.resolve(window.AMap);
  if (loading) return loading;

  const key = import.meta.env.VITE_AMAP_KEY;
  if (!key) {
    return Promise.reject(
      new AmapUnavailableError('MISSING_KEY', '未配置高德地图 Key（VITE_AMAP_KEY）'),
    );
  }

  // 安全密钥必须在 JS API 脚本执行前设置好，否则鉴权会失败
  const securityCode = import.meta.env.VITE_AMAP_SECURITY_CODE;
  if (securityCode) {
    window._AMapSecurityConfig = { securityJsCode: securityCode };
  }

  loading = new Promise<AMapApi>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new AmapUnavailableError('TIMEOUT', '高德地图脚本加载超时，请检查网络后重试'));
    }, LOAD_TIMEOUT_MS);

    const cleanup = () => {
      window.clearTimeout(timeout);
      const el = document.getElementById(SCRIPT_ID);
      el?.removeEventListener('error', onError);
      // 超时/失败时把坏脚本清掉，允许用户点"重试"重新加载
      if (!window.AMap) el?.remove();
    };

    const onError = () => {
      cleanup();
      loading = null;
      reject(new AmapUnavailableError('LOAD_FAILED', '高德地图脚本加载失败，请检查网络或 Key 白名单'));
    };

    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.async = true;
    // 注意：不要把 plugin= 拼进这个 URL。
    // 实测（Chrome + 高德 JS API 2.0）带上 plugin 参数后底图瓦片不再渲染，
    // 只剩 logo 与比例尺一样空白的画布；改成加载完再按需 AMap.plugin() 拉插件就正常。
    script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}`;
    script.addEventListener('error', onError);
    script.addEventListener('load', () => {
      window.clearTimeout(timeout);
      if (!window.AMap) {
        loading = null;
        reject(new AmapUnavailableError('LOAD_FAILED', '高德地图脚本已加载但未就绪'));
        return;
      }
      resolve(window.AMap);
    });
    document.head.appendChild(script);
  }).catch((err: unknown) => {
    loading = null;
    throw err;
  });

  return loading;
}

/**
 * 按需加载插件（AMap.Geolocation / AMap.Scale 之类）。
 *
 * 为什么不把插件写进脚本 URL：实测带 `plugin=` 参数时底图瓦片不渲染（见上面的注释）。
 * AMap.plugin 返回 Promise 形式的 API，高德 2.0 支持；这里统一包一层并给出超时，
 * 失败时只让"定位/比例尺"降级，不影响地图本身。
 */
export function loadAmapPlugins(names: string[], timeoutMs = 8000): Promise<void> {
  const api = window.AMap;
  if (!api) return Promise.reject(new AmapUnavailableError('LOAD_FAILED', '地图尚未加载完成'));
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new AmapUnavailableError('TIMEOUT', '地图插件加载超时')),
      timeoutMs,
    );
    try {
      api.plugin(names, () => {
        window.clearTimeout(timer);
        resolve();
      });
    } catch (err) {
      window.clearTimeout(timer);
      reject(err);
    }
  });
}

/** 从 AMap 的 Bounds 对象里取四个边界（高德给的是 LatLng 对象） */
export function readBounds(amapBounds: any): MapBounds | null {  if (!amapBounds) return null;
  const northEast = amapBounds.getNorthEast?.();
  const southWest = amapBounds.getSouthWest?.();
  if (!northEast || !southWest) return null;
  return {
    minLat: southWest.getLat(),
    maxLat: northEast.getLat(),
    minLng: southWest.getLng(),
    maxLng: northEast.getLng(),
  };
}
