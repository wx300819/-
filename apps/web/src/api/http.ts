import axios, { AxiosError, type AxiosAdapter, type AxiosRequestConfig } from 'axios';
import type { ApiFailure, ApiResponse, ApiSuccess, ErrorCode } from '@catmap/shared';

const TOKEN_KEY = 'catmap.tokens.v1';

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
}

/** token 的读写单独抽出来：http 层和 store 都要用，放 store 里会循环依赖 */
export const tokenStorage = {
  read(): StoredTokens | null {
    try {
      const raw = localStorage.getItem(TOKEN_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<StoredTokens>;
      if (!parsed.accessToken || !parsed.refreshToken) return null;
      return { accessToken: parsed.accessToken, refreshToken: parsed.refreshToken };
    } catch {
      return null;
    }
  },
  write(tokens: StoredTokens): void {
    localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens));
  },
  clear(): void {
    localStorage.removeItem(TOKEN_KEY);
  },
  get accessToken(): string | null {
    return this.read()?.accessToken ?? null;
  },
};

/** 前端侧的错误对象：把后端的统一错误包翻译成可 throw 的异常 */
export class WebApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly fields?: Record<string, string>;

  constructor(code: ErrorCode, message: string, status: number, fields?: Record<string, string>) {
    super(message);
    this.name = 'WebApiError';
    this.code = code;
    this.status = status;
    this.fields = fields;
  }
}

const client = axios.create({
  baseURL: '/api/v1',
  timeout: 20_000,
  headers: { 'Content-Type': 'application/json' },
});

/** 请求拦截：带上 access token */
client.interceptors.request.use((config) => {
  const token = tokenStorage.accessToken;
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`);
  }
  return config;
});

/** 单飞刷新：并发的多个 401 只触发一次 refresh，其余排队等结果 */
let refreshPromise: Promise<StoredTokens> | null = null;

async function refreshTokens(): Promise<StoredTokens> {
  const stored = tokenStorage.read();
  if (!stored) throw new WebApiError('UNAUTHORIZED', '请先登录', 401);

  const res = await axios.post<ApiResponse<{ tokens: StoredTokens }>>(
    '/api/v1/auth/refresh',
    { refreshToken: stored.refreshToken },
    { headers: { 'Content-Type': 'application/json' }, timeout: 20_000 },
  );

  const payload = res.data;
  if (!payload.ok) throw new WebApiError(payload.error.code, payload.error.message, 401);
  const tokens = payload.data.tokens;
  tokenStorage.write(tokens);
  return tokens;
}

function ensureRefresh(): Promise<StoredTokens> {
  if (!refreshPromise) {
    refreshPromise = refreshTokens().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

/**
 * 演示模式用：把请求交给浏览器内存里的假后端。
 * 只有 main.ts 在 VITE_DEMO_MODE=1 时才会调用，正常构建不会进产物。
 */
export function useDemoAdapter(adapter: AxiosAdapter): void {
  client.defaults.adapter = adapter;
}

export interface RetriableConfig extends AxiosRequestConfig {
  _retried?: boolean;
}

client.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiFailure>) => {
    const config = error.config as RetriableConfig | undefined;
    const status = error.response?.status;
    const code = error.response?.data?.error?.code;

    // access token 过期：自动刷新并重放一次，用户无感
    const isExpired = status === 401 && (code === 'TOKEN_EXPIRED' || code === 'TOKEN_INVALID' || code === 'UNAUTHORIZED');
    if (isExpired && config && !config._retried && tokenStorage.read()) {
      config._retried = true;
      try {
        const tokens = await ensureRefresh();
        config.headers = { ...(config.headers ?? {}), Authorization: `Bearer ${tokens.accessToken}` };
        return await client.request(config);
      } catch {
        tokenStorage.clear();
        // 交给上层 store 处理跳登录
        throw new WebApiError('UNAUTHORIZED', '登录已过期，请重新登录', 401);
      }
    }

    throw toWebApiError(error);
  },
);

function toWebApiError(error: AxiosError<ApiFailure>): WebApiError {
  const payload = error.response?.data;
  if (payload && payload.ok === false) {
    return new WebApiError(
      payload.error.code,
      payload.error.message,
      error.response?.status ?? 0,
      payload.error.fields,
    );
  }
  if (error.code === 'ECONNABORTED') {
    return new WebApiError('SERVICE_UNAVAILABLE', '请求超时，请检查网络后重试', 0);
  }
  if (!error.response) {
    return new WebApiError('SERVICE_UNAVAILABLE', '无法连接服务器，请确认后端已启动', 0);
  }
  return new WebApiError('INTERNAL_ERROR', '服务器暂时不可用，请稍后重试', error.response.status);
}

/** 统一请求入口：成功直接返回 data，失败抛 WebApiError */
export async function request<T>(config: AxiosRequestConfig): Promise<T> {
  const response = await client.request<ApiSuccess<T>>(config);
  return response.data.data;
}

export const api = {
  get: <T>(url: string, config?: AxiosRequestConfig) => request<T>({ ...config, method: 'GET', url }),
  post: <T>(url: string, data?: unknown, config?: AxiosRequestConfig) =>
    request<T>({ ...config, method: 'POST', url, data }),
  patch: <T>(url: string, data?: unknown, config?: AxiosRequestConfig) =>
    request<T>({ ...config, method: 'PATCH', url, data }),
  delete: <T>(url: string, config?: AxiosRequestConfig) => request<T>({ ...config, method: 'DELETE', url }),
};
