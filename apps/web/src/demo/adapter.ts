import type { AxiosAdapter, AxiosResponse } from 'axios';
import type {
  AdminReportItem,
  AdminStats,
  AdminUserItem,
  ApiFailure,
  ApiSuccess,
  AuthResult,
  CampusDto,
  CatCreatedResult,
  CatDetail,
  CatMapPoint,
  CatMapResult,
  CheckinResult,
  CommentDto,
  CommentList,
  CreateCatPayload,
  CreateSightingPayload,
  ErrorCode,
  FollowedCatItem,
  MediaDto,
  MyCatItem,
  MyCatList,
  NotificationDto,
  NotificationList,
  Paginated,
  ReportCreatedResult,
  ReviewBatchResult,
  ReviewStatus,
  ShortLinkDto,
  SightingCreatedResult,
  SightingEditDto,
  SightingTimelineItem,
  ToggleResult,
  UpdateCatPayload,
  UpdateSightingPayload,
  UploadedMedia,
  UserPublic,
  UserSelf,
} from '@catmap/shared';
import { LIMITS } from '@catmap/shared';
import {
  DEMO_CAMPUSES,
  DEMO_CAMPUS_BY_CODE,
  DEMO_CATS,
  DEMO_COMMENTS,
  DEMO_NOTIFICATIONS,
  DEMO_PEERS,
  DEMO_USER,
  type DemoCat,
  type DemoSighting,
} from './data';

/**
 * 演示模式的「假后端」。
 *
 * 走 axios 的 adapter 层：所有 `/api/v1/*` 请求在这里被拦截、在内存里应答，
 * 不产生任何真实网络请求。好处是：
 *  - 页面代码完全不用改（还是调同一套 api 客户端）；
 *  - 静态托管就能跑（GitHub Pages / Netlify / 直接开 dist 的 index.html）。
 *
 * 状态只存在这次会话里，刷新即还原成 `data.ts` 的初始数据。
 */

/** 是否处于演示模式（Vite 构建时注入） */
export const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === '1';

const JSON_HEADERS = { 'content-type': 'application/json' };

/* ------------------------------------------------ 内存状态 */

const cats: DemoCat[] = structuredClone(DEMO_CATS);
let comments: CommentDto[] = structuredClone(DEMO_COMMENTS);
let notifications: NotificationDto[] = structuredClone(DEMO_NOTIFICATIONS);

const likes = new Map<string, Set<string>>();
const follows = new Map<string, Set<string>>();
const checkins = new Map<string, Set<string>>();
const mediaById = new Map<string, MediaDto>();
const shortLinks = new Map<string, { targetPath: string; title: string | null; visitCount: number }>();
const reports: AdminReportItem[] = [
  {
    id: 'demo-report-1',
    targetType: 'CAT',
    targetId: 'demo-cat-xiaohei',
    reason: 'DUPLICATE',
    detail: '好像和「老玳瑁」是同一只？麻烦核对一下。',
    status: 'PENDING',
    createdAt: '2026-11-30T06:20:00.000Z',
    reporter: DEMO_PEERS['demo-user-zhou']!,
    targetTitle: '小黑',
    targetPath: '/cats/demo-cat-xiaohei',
    resolutionNote: null,
  },
];

let currentUser: UserSelf | null = null;

/** 「今天」用浏览器本地时区算，演示模式下这就是用户看到的今天 */
function localDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function likeKey(catId: string): Set<string> {
  let set = likes.get(catId);
  if (!set) {
    set = new Set();
    const cat = cats.find((c) => c.id === catId);
    if (cat?.likedByMe) set.add(DEMO_USER.id);
    likes.set(catId, set);
  }
  return set;
}

function followKey(catId: string): Set<string> {
  let set = follows.get(catId);
  if (!set) {
    set = new Set();
    const cat = cats.find((c) => c.id === catId);
    if (cat?.followedByMe) set.add(DEMO_USER.id);
    follows.set(catId, set);
  }
  return set;
}

function hasCheckedInToday(catId: string, userId: string): boolean {
  const set = checkins.get(`${catId}:${localDateKey(new Date())}`);
  return set?.has(userId) ?? false;
}

/* ------------------------------------------------ 坐标与距离 */

/** 稳定伪随机的模糊点：同一只猫每次得到同一个点，访客无法靠多次采样求平均 */
function fuzzyPoint(cat: DemoCat): { lat: number; lng: number } {
  let hash = 0;
  for (const ch of cat.id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const angle = ((hash % 360) * Math.PI) / 180;
  const radius = 40 + (hash % 61);
  return {
    lat: Number((cat.lat + (radius * Math.cos(angle)) / 111_320).toFixed(6)),
    lng: Number((cat.lng + (radius * Math.sin(angle)) / (111_320 * Math.cos((cat.lat * Math.PI) / 180))).toFixed(6)),
  };
}

/** 请求体里的时间可能是 Date（shared schema 用 z.coerce.date），统一成 ISO 字符串 */
function iso(value: string | Date | undefined, fallback: string): string {
  if (!value) return fallback;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? fallback : d.toISOString();
}

function haversineMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const rad = (v: number) => (v * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(s)));
}

/* ------------------------------------------------ 视图转换 */

function viewerIsAuthed(): boolean {
  return currentUser !== null;
}

function canSeeExact(cat: DemoCat): boolean {
  if (!viewerIsAuthed()) return false;
  return cat.locationPrivacy !== 'FUZZY_ALWAYS' || cat.createdById === currentUser!.id || currentUser!.role === 'ADMIN';
}

function pointOf(cat: DemoCat, viewer: { lat?: number; lng?: number } | null): CatMapPoint {
  const exact = canSeeExact(cat);
  const coords = exact ? { lat: cat.lat, lng: cat.lng } : fuzzyPoint(cat);
  const campus = DEMO_CAMPUS_BY_CODE.get(cat.campusCode)!;
  return {
    id: cat.id,
    name: cat.name,
    campusCode: cat.campusCode,
    campusName: campus.name,
    status: cat.status,
    coatColor: cat.coatColor,
    sex: cat.sex,
    neutered: cat.neutered,
    earTip: cat.earTip,
    coverUrl: null,
    sightingCount: cat.sightings.filter((s) => s.reviewStatus === 'APPROVED').length,
    likeCount: cat.likeCount,
    followCount: cat.followCount,
    lastSeenAt: cat.lastSeenAt,
    lat: coords.lat,
    lng: coords.lng,
    locationFuzzy: !exact,
    distanceM: viewer?.lat != null && viewer?.lng != null ? haversineMeters(viewer as { lat: number; lng: number }, coords) : null,
  };
}

function timelineItem(cat: DemoCat, s: DemoSighting): SightingTimelineItem {
  const exact = canSeeExact(cat);
  const author = DEMO_PEERS[s.authorId] ?? DEMO_USER;
  return {
    id: s.id,
    kind: s.kind,
    note: s.note,
    sightedAt: s.sightedAt,
    createdAt: s.createdAt,
    lat: exact ? s.lat : null,
    lng: exact ? s.lng : null,
    locationFuzzy: !exact && s.lat != null,
    photos: s.photos,
    observedHealth: s.observedHealth,
    observedNeutered: s.observedNeutered,
    observedEarTip: s.observedEarTip,
    author,
    reviewStatus: s.reviewStatus,
    likeCount: 0,
    commentCount: 0,
    canEdit: viewerIsAuthed() && (s.authorId === currentUser!.id || currentUser!.role === 'ADMIN'),
  };
}

function visibleSightings(cat: DemoCat): DemoSighting[] {
  return cat.sightings
    .filter((s) => s.reviewStatus === 'APPROVED' || (viewerIsAuthed() && (s.authorId === currentUser!.id || currentUser!.role === 'ADMIN')))
    .sort((a, b) => b.sightedAt.localeCompare(a.sightedAt));
}

function detailOf(cat: DemoCat, page: number, pageSize: number): CatDetail {
  const campus = DEMO_CAMPUS_BY_CODE.get(cat.campusCode)!;
  const all = visibleSightings(cat);
  const rows = all.slice((page - 1) * pageSize, page * pageSize);
  const exact = canSeeExact(cat);
  const coords = exact ? { lat: cat.lat, lng: cat.lng } : fuzzyPoint(cat);
  const withPhotos = all.find((s) => s.photos.length > 0);

  return {
    id: cat.id,
    name: cat.name,
    description: cat.description,
    reviewStatus: cat.reviewStatus,
    reviewNote: cat.reviewNote,
    campusCode: cat.campusCode,
    campusName: campus.name,
    status: cat.status,
    sex: cat.sex,
    coatColor: cat.coatColor,
    health: cat.health,
    temperament: cat.temperament,
    neutered: cat.neutered,
    earTip: cat.earTip,
    isMissing: cat.isMissing,
    isDeceased: cat.isDeceased,
    activeTime: cat.activeTime,
    locationPrivacy: cat.locationPrivacy,
    lat: coords.lat,
    lng: coords.lng,
    locationFuzzy: !exact,
    photos: withPhotos?.photos ?? [],
    likeCount: cat.likeCount,
    followCount: cat.followCount,
    commentCount: comments.filter((c) => c.parentId === null).length,
    sightingCount: all.filter((s) => s.kind === 'OBSERVATION').length,
    lastSeenAt: cat.lastSeenAt,
    createdAt: cat.createdAt,
    createdBy: DEMO_PEERS[cat.createdById] ?? DEMO_USER,
    canEdit: viewerIsAuthed() && (cat.createdById === currentUser!.id || currentUser!.role === 'ADMIN'),
    liked: likes.get(cat.id)?.has(currentUser?.id ?? '') ?? false,
    followed: follows.get(cat.id)?.has(currentUser?.id ?? '') ?? false,
    checkedInToday: currentUser ? hasCheckedInToday(cat.id, currentUser.id) : false,
    sightings: { items: rows.map((s) => timelineItem(cat, s)), page, pageSize, total: all.length, hasMore: page * pageSize < all.length },
  };
}

function myCatItem(cat: DemoCat): MyCatItem {
  const campus = DEMO_CAMPUS_BY_CODE.get(cat.campusCode)!;
  return {
    id: cat.id,
    name: cat.name,
    campusCode: cat.campusCode,
    campusName: campus.name,
    status: cat.status,
    reviewStatus: cat.reviewStatus,
    reviewNote: cat.reviewNote,
    coverUrl: null,
    sightingCount: cat.sightings.length,
    likeCount: cat.likeCount,
    lastSeenAt: cat.lastSeenAt,
    createdAt: cat.createdAt,
  };
}

function followedItem(cat: DemoCat): FollowedCatItem {
  return {
    ...myCatItem(cat),
    followedAt: cat.createdAt,
    hasUpdate: cat.lastSeenAt > new Date(Date.now() - 7 * 86_400_000).toISOString(),
  };
}

/* ------------------------------------------------ 响应工具 */

function ok<T>(data: T, status = 200): AxiosResponse<ApiSuccess<T>> {
  return {
    data: { ok: true, data, requestId: 'demo' } as ApiSuccess<T>,
    status,
    statusText: 'OK',
    headers: JSON_HEADERS,
    config: {} as never,
  } as AxiosResponse<ApiSuccess<T>>;
}

interface DemoTokens {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;
  refreshTokenExpiresIn: number;
}

function tokens(): DemoTokens {
  return {
    accessToken: 'demo-access-token',
    refreshToken: 'demo-refresh-token',
    accessTokenExpiresIn: 900,
    refreshTokenExpiresIn: 2_592_000,
  };
}

function authResult(user: UserSelf): AuthResult {
  return { user, tokens: tokens() };
}

function fail(status: number, code: ErrorCode, message: string, fields?: Record<string, string>): never {
  const payload: ApiFailure = { ok: false, error: { code, message, fields }, requestId: 'demo' };
  // 形状与 axios 的错误对齐，http.ts 的拦截器才能把它翻译成 WebApiError
  throw {
    isAxiosError: true,
    response: { status, data: payload, statusText: 'ERROR', headers: JSON_HEADERS },
    config: {},
  };
}

function requireUser(): UserSelf {
  if (!currentUser) fail(401, 'UNAUTHORIZED', '请先登录');
  return currentUser!;
}

function notFound(message: string): never {
  fail(404, 'NOT_FOUND', message);
}

/* ------------------------------------------------ 路由 */

interface DemoRequest {
  method: string;
  path: string;
  query: Record<string, string>;
  body: Record<string, unknown>;
}

function readQuery(url: string, params: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  const queryString = url.includes('?') ? url.slice(url.indexOf('?') + 1) : '';
  for (const [k, v] of new URLSearchParams(queryString)) out[k] = v;
  if (params && typeof params === 'object') {
    for (const [k, v] of Object.entries(params as Record<string, unknown>)) {
      if (v == null) continue;
      out[k] = String(v);
    }
  }
  return out;
}

function splitList(value: string | undefined): string[] | undefined {
  if (!value) return undefined;
  return value.split(',').map((v) => v.trim()).filter(Boolean);
}

function pageOf(query: Record<string, string>, fallbackSize = 20): { page: number; pageSize: number } {
  const page = Math.max(1, Number(query.page ?? 1) || 1);
  const pageSize = Math.min(LIMITS.pageSizeMax, Math.max(1, Number(query.pageSize ?? fallbackSize) || fallbackSize));
  return { page, pageSize };
}

function handle(req: DemoRequest): unknown {
  const { method, path, query, body } = req;

  /* ---- 账号 ---- */
  if (method === 'POST' && path === '/auth/login') return authResult(DEMO_USER);
  if (method === 'POST' && path === '/auth/register') {
    const displayName = typeof body.displayName === 'string' && body.displayName.trim() ? body.displayName.trim() : '新同学';
    const user: UserSelf = { ...DEMO_USER, id: 'demo-user-new', displayName, role: 'USER', hasStudentNo: false, studentNoMasked: null, studentNoVerified: false, enrollYear: null };
    currentUser = user;
    return authResult(user);
  }
  if (method === 'POST' && path === '/auth/refresh') {
    currentUser = currentUser ?? DEMO_USER;
    return authResult(currentUser);
  }
  if (method === 'POST' && path === '/auth/logout') {
    currentUser = null;
    return { loggedOut: true };
  }
  if (method === 'GET' && path === '/auth/me') {
    if (!currentUser) fail(401, 'UNAUTHORIZED', '请先登录');
    return { user: currentUser };
  }

  /* ---- 用户资料 ---- */
  if (method === 'PATCH' && path === '/users/me') {
    const user = requireUser();
    const next: UserSelf = {
      ...user,
      displayName: typeof body.displayName === 'string' ? body.displayName : user.displayName,
      defaultLocationPrivacy: body.defaultLocationPrivacy === 'FUZZY_ALWAYS' ? 'FUZZY_ALWAYS' : body.defaultLocationPrivacy === 'DEFAULT' ? 'DEFAULT' : user.defaultLocationPrivacy,
    };
    currentUser = next;
    return next;
  }
  if (method === 'POST' && path === '/users/me/password') return authResult(requireUser());
  if (method === 'POST' && path === '/users/me/student-no') {
    const user = requireUser();
    const next: UserSelf = { ...user, hasStudentNo: true, studentNoVerified: true, studentNoMasked: '82******01', enrollYear: Number(body.enrollYear) || user.enrollYear };
    currentUser = next;
    return next;
  }

  /* ---- 元信息 ---- */
  if (method === 'GET' && path === '/config') {
    return {
      autoApprove: { cat: true, sighting: true, checkin: true },
      requireVerification: false,
      maxImages: LIMITS.maxImagesPerSighting,
      maxImageMB: LIMITS.maxImageMB,
      fuzzyRadiusM: LIMITS.fuzzyRadiusMaxM,
      appBaseUrl: window.location.origin,
    };
  }
  if (method === 'GET' && path === '/campuses') return DEMO_CAMPUSES;
  if (method === 'GET' && path === '/campuses/nearest') {
    const lat = Number(query.lat);
    const lng = Number(query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const at = (c: CampusDto) => ({ lat: c.centerLat, lng: c.centerLng });
    const sorted = [...DEMO_CAMPUSES].sort((a, b) => haversineMeters({ lat, lng }, at(a)) - haversineMeters({ lat, lng }, at(b)));
    return { campus: sorted[0], distanceM: haversineMeters({ lat, lng }, at(sorted[0]!)) };
  }

  /* ---- 地图与列表 ---- */
  if (method === 'GET' && path === '/cats/map') {
    const campusCode = query.campusCode;
    const statuses = splitList(query.status);
    const coats = splitList(query.coatColor);
    const lat = Number(query.lat);
    const lng = Number(query.lng);
    const viewer = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
    const items = cats
      .filter((c) => c.reviewStatus === 'APPROVED')
      .filter((c) => !campusCode || c.campusCode === campusCode)
      .filter((c) => !statuses || statuses.includes(c.status))
      .filter((c) => !coats || coats.includes(c.coatColor))
      .map((c) => pointOf(c, viewer));
    const result: CatMapResult = { items: items.slice(0, LIMITS.mapMaxPoints), truncated: items.length > LIMITS.mapMaxPoints };
    return result;
  }

  if (method === 'GET' && path === '/cats') {
    const { page, pageSize } = pageOf(query);
    const campusCode = query.campusCode;
    const statuses = splitList(query.status);
    const coats = splitList(query.coatColor);
    const lat = Number(query.lat);
    const lng = Number(query.lng);
    const viewer = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
    let items = cats
      .filter((c) => c.reviewStatus === 'APPROVED')
      .filter((c) => !campusCode || c.campusCode === campusCode)
      .filter((c) => !statuses || statuses.includes(c.status))
      .filter((c) => !coats || coats.includes(c.coatColor))
      .map((c) => pointOf(c, viewer));

    if (query.sort === 'distance') {
      items = items.sort((a, b) => (a.distanceM ?? Number.MAX_SAFE_INTEGER) - (b.distanceM ?? Number.MAX_SAFE_INTEGER));
    } else {
      items = items.sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
    }

    const pageItems = items.slice((page - 1) * pageSize, page * pageSize);
    const result: Paginated<CatMapPoint> = { items: pageItems, page, pageSize, total: items.length, hasMore: page * pageSize < items.length };
    return result;
  }

  /* ---- 猫档案写入 ---- */
  if (method === 'POST' && path === '/cats') {
    const user = requireUser();
    const payload = body as unknown as CreateCatPayload;
    const campus = DEMO_CAMPUS_BY_CODE.get(payload.campusCode);
    if (!campus) fail(400, 'VALIDATION_FAILED', '校区不存在');
    const id = `demo-cat-new-${Date.now()}`;
    const sightingId = `demo-sighting-new-${Date.now()}`;
    const now = new Date().toISOString();
    const cat: DemoCat = {
      id,
      name: payload.name ?? null,
      description: payload.description ?? null,
      campusCode: payload.campusCode,
      status: 'NORMAL',
      sex: payload.sex ?? 'UNKNOWN',
      coatColor: payload.coatColor ?? 'OTHER',
      health: payload.health ?? 'UNKNOWN',
      temperament: payload.temperament ?? 'UNKNOWN',
      neutered: payload.neutered ?? false,
      earTip: payload.earTip ?? false,
      isMissing: payload.isMissing ?? false,
      isDeceased: payload.isDeceased ?? false,
      activeTime: payload.activeTime ?? null,
      locationPrivacy: payload.locationPrivacy ?? 'DEFAULT',
      lat: Number(payload.lat),
      lng: Number(payload.lng),
      reviewStatus: 'APPROVED',
      reviewNote: null,
      createdById: user.id,
      createdAt: now,
      lastSeenAt: iso(payload.sightedAt, now),
      likeCount: 0,
      followCount: 0,
      commentCount: 0,
      sightings: [
        {
          id: sightingId,
          kind: 'OBSERVATION',
          note: payload.note ?? null,
          sightedAt: iso(payload.sightedAt, now),
          createdAt: now,
          lat: Number(payload.lat),
          lng: Number(payload.lng),
          observedHealth: payload.observedHealth ?? null,
          observedNeutered: payload.observedNeutered ?? null,
          observedEarTip: payload.observedEarTip ?? null,
          photos: (payload.mediaIds ?? []).map((mid) => mediaById.get(mid)).filter((m): m is MediaDto => Boolean(m)),
          authorId: user.id,
          reviewStatus: 'APPROVED',
        },
      ],
    };
    cats.unshift(cat);
    const result: CatCreatedResult = { catId: id, sightingId, reviewStatus: 'APPROVED', visibleOnMap: true };
    return { status: 201, data: result };
  }

  const catLike = /^\/cats\/([^/]+)\/(like|follow|checkin)$/.exec(path);
  if (method === 'POST' && catLike) {
    const user = requireUser();
    const catId = catLike[1]!;
    const action = catLike[2]!;
    const cat = cats.find((c) => c.id === catId);
    if (!cat) notFound('这只猫的档案不存在或已被删除');

    if (action === 'like') {
      const set = likeKey(catId);
      const active = !set.has(user.id);
      if (active) {
        set.add(user.id);
        cat.likeCount += 1;
      } else {
        set.delete(user.id);
        cat.likeCount = Math.max(0, cat.likeCount - 1);
      }
      const result: ToggleResult = { active, count: cat.likeCount };
      return result;
    }

    if (action === 'follow') {
      const set = followKey(catId);
      const active = !set.has(user.id);
      if (active) {
        set.add(user.id);
        cat.followCount += 1;
      } else {
        set.delete(user.id);
        cat.followCount = Math.max(0, cat.followCount - 1);
      }
      const result: ToggleResult = { active, count: cat.followCount };
      return result;
    }

    const key = `${catId}:${localDateKey(new Date())}`;
    const set = checkins.get(key) ?? new Set<string>();
    checkins.set(key, set);
    if (set.has(user.id)) {
      const result: CheckinResult = { sightingId: '', catId, lastSeenAt: cat.lastSeenAt, sightingCount: cat.sightings.length, alreadyCheckedIn: true };
      return result;
    }
    set.add(user.id);
    const now = new Date().toISOString();
    const s: DemoSighting = {
      id: `demo-checkin-new-${Date.now()}`,
      kind: 'CHECKIN',
      note: null,
      sightedAt: now,
      createdAt: now,
      lat: null,
      lng: null,
      observedHealth: null,
      observedNeutered: null,
      observedEarTip: null,
      photos: [],
      authorId: user.id,
      reviewStatus: 'APPROVED',
    };
    cat.sightings.unshift(s);
    cat.lastSeenAt = now;
    const result: CheckinResult = { sightingId: s.id, catId, lastSeenAt: now, sightingCount: cat.sightings.length, alreadyCheckedIn: false };
    return result;
  }

  const catSightings = /^\/cats\/([^/]+)\/sightings$/.exec(path);
  if (method === 'POST' && catSightings) {
    const user = requireUser();
    const cat = cats.find((c) => c.id === catSightings[1]);
    if (!cat) notFound('这只猫的档案不存在或已被删除');
    const payload = body as unknown as CreateSightingPayload;
    const now = new Date().toISOString();
    const s: DemoSighting = {
      id: `demo-sighting-new-${Date.now()}`,
      kind: 'OBSERVATION',
      note: payload.note ?? null,
      sightedAt: iso(payload.sightedAt, now),
      createdAt: now,
      lat: Number(payload.lat),
      lng: Number(payload.lng),
      observedHealth: payload.observedHealth ?? null,
      observedNeutered: payload.observedNeutered ?? null,
      observedEarTip: payload.observedEarTip ?? null,
      photos: (payload.mediaIds ?? []).map((mid) => mediaById.get(mid)).filter((m): m is MediaDto => Boolean(m)),
      authorId: user.id,
      reviewStatus: 'APPROVED',
    };
    cat.sightings.unshift(s);
    if (s.sightedAt >= cat.lastSeenAt) cat.lastSeenAt = s.sightedAt;
    const result: SightingCreatedResult = {
      catId: cat.id,
      sightingId: s.id,
      reviewStatus: 'APPROVED',
      status: cat.status,
      lastSeenAt: cat.lastSeenAt,
      sightingCount: cat.sightings.length,
      visibleOnMap: true,
    };
    return { status: 201, data: result };
  }

  if (method === 'GET' && /^\/cats\/[^/]+$/.test(path)) {
    const id = path.slice('/cats/'.length);
    const cat = cats.find((c) => c.id === id);
    if (!cat) notFound('这只猫的档案不存在或已被删除');
    const { page, pageSize } = pageOf(query, LIMITS.pageSizeDefault);
    return detailOf(cat, page, pageSize);
  }

  if (method === 'PATCH' && /^\/cats\/[^/]+$/.test(path)) {
    const user = requireUser();
    const cat = cats.find((c) => c.id === path.slice('/cats/'.length));
    if (!cat) notFound('这只猫的档案不存在或已被删除');
    if (cat.createdById !== user.id && user.role !== 'ADMIN') fail(403, 'FORBIDDEN', '只能编辑自己创建的档案');
    const payload = body as unknown as UpdateCatPayload;
    Object.assign(cat, {
      name: payload.name ?? cat.name,
      description: payload.description ?? cat.description,
      sex: payload.sex ?? cat.sex,
      coatColor: payload.coatColor ?? cat.coatColor,
      health: payload.health ?? cat.health,
      temperament: payload.temperament ?? cat.temperament,
      neutered: payload.neutered ?? cat.neutered,
      earTip: payload.earTip ?? cat.earTip,
      isMissing: payload.isMissing ?? cat.isMissing,
      isDeceased: payload.isDeceased ?? cat.isDeceased,
      activeTime: payload.activeTime ?? cat.activeTime,
      locationPrivacy: payload.locationPrivacy ?? cat.locationPrivacy,
      lat: payload.lat != null ? Number(payload.lat) : cat.lat,
      lng: payload.lng != null ? Number(payload.lng) : cat.lng,
    });
    return { reviewStatus: cat.reviewStatus, status: cat.status };
  }

  if (method === 'DELETE' && /^\/cats\/[^/]+$/.test(path)) {
    const user = requireUser();
    const index = cats.findIndex((c) => c.id === path.slice('/cats/'.length));
    if (index < 0) notFound('这只猫的档案不存在或已被删除');
    if (cats[index]!.createdById !== user.id && user.role !== 'ADMIN') fail(403, 'FORBIDDEN', '只能删除自己创建的档案');
    cats.splice(index, 1);
    return { deleted: true };
  }

  /* ---- 观测 ---- */
  if (method === 'GET' && /^\/sightings\/[^/]+$/.test(path)) {
    const user = requireUser();
    const sightingId = path.slice('/sightings/'.length);
    const cat = cats.find((c) => c.sightings.some((s) => s.id === sightingId));
    if (!cat) notFound('观测记录不存在');
    const s = cat.sightings.find((x) => x.id === sightingId)!;
    if (s.authorId !== user.id && user.role !== 'ADMIN') fail(403, 'FORBIDDEN', '只能查看自己提交的观测');
    const dto: SightingEditDto = {
      id: s.id,
      catId: cat.id,
      catName: cat.name,
      sightedAt: s.sightedAt,
      note: s.note,
      lat: s.lat,
      lng: s.lng,
      photos: s.photos,
      reviewStatus: s.reviewStatus,
    };
    return dto;
  }

  if (method === 'PATCH' && /^\/sightings\/[^/]+$/.test(path)) {
    const user = requireUser();
    const sightingId = path.slice('/sightings/'.length);
    const cat = cats.find((c) => c.sightings.some((s) => s.id === sightingId));
    if (!cat) notFound('观测记录不存在');
    const s = cat.sightings.find((x) => x.id === sightingId)!;
    if (s.authorId !== user.id && user.role !== 'ADMIN') fail(403, 'FORBIDDEN', '只能编辑自己提交的观测');
    const payload = body as unknown as UpdateSightingPayload;
    s.note = payload.note ?? s.note;
    s.sightedAt = iso(payload.sightedAt, s.sightedAt);
    if (payload.lat != null) s.lat = Number(payload.lat);
    if (payload.lng != null) s.lng = Number(payload.lng);
    if (payload.mediaIds) {
      s.photos = payload.mediaIds.map((mid) => mediaById.get(mid)).filter((m): m is MediaDto => Boolean(m));
    }
    return { reviewStatus: s.reviewStatus };
  }

  if (method === 'DELETE' && /^\/sightings\/[^/]+$/.test(path)) {
    const user = requireUser();
    const sightingId = path.slice('/sightings/'.length);
    const cat = cats.find((c) => c.sightings.some((s) => s.id === sightingId));
    if (!cat) notFound('观测记录不存在');
    const s = cat.sightings.find((x) => x.id === sightingId)!;
    if (s.authorId !== user.id && user.role !== 'ADMIN') fail(403, 'FORBIDDEN', '只能删除自己提交的观测');
    cat.sightings = cat.sightings.filter((x) => x.id !== sightingId);
    return { deleted: true };
  }

  /* ---- 评论 ---- */
  const commentPath = /^\/(cats|sightings)\/([^/]+)\/comments$/.exec(path);
  if (method === 'GET' && commentPath) {
    const { page, pageSize } = pageOf(query);
    const tops = comments.filter((c) => c.parentId === null);
    const rows = tops.slice((page - 1) * pageSize, page * pageSize);
    const withReplies = rows.flatMap((top) => [top, ...comments.filter((c) => c.parentId === top.id)]);
    const result: CommentList = { items: withReplies, page, pageSize, total: tops.length, hasMore: page * pageSize < tops.length };
    return result;
  }
  if (method === 'POST' && commentPath) {
    const user = requireUser();
    const content = typeof body.content === 'string' ? body.content.trim() : '';
    if (!content) fail(400, 'VALIDATION_FAILED', '评论内容不能为空');
    const parentId = typeof body.parentId === 'string' && body.parentId ? body.parentId : null;
    const parent = parentId ? comments.find((c) => c.id === parentId) : null;
    if (parentId && !parent) fail(400, 'VALIDATION_FAILED', '要回复的评论不存在');
    const dto: CommentDto = {
      id: `demo-comment-new-${Date.now()}`,
      content,
      createdAt: new Date().toISOString(),
      author: DEMO_PEERS[user.id] ?? { id: user.id, displayName: user.displayName, avatarUrl: null, studentNoVerified: user.studentNoVerified, enrollYear: user.enrollYear, createdAt: user.createdAt },
      parentId: parent ? (parent.parentId ?? parent.id) : null,
      replyToName: parent ? parent.author.displayName : null,
      likeCount: 0,
      canDelete: true,
    };
    comments = [...comments, dto];
    return { status: 201, data: dto };
  }
  if (method === 'DELETE' && /^\/comments\/[^/]+$/.test(path)) {
    const user = requireUser();
    const id = path.slice('/comments/'.length);
    const target = comments.find((c) => c.id === id);
    if (!target) notFound('评论不存在');
    if (!target.canDelete && user.role !== 'ADMIN') fail(403, 'FORBIDDEN', '只能删除自己的评论');
    comments = comments.filter((c) => c.id !== id && c.parentId !== id);
    return { deleted: true };
  }

  /* ---- 举报 ---- */
  if (method === 'POST' && path === '/reports') {
    const user = requireUser();
    const targetId = String(body.targetId ?? '');
    const targetType = String(body.targetType ?? 'CAT') as AdminReportItem['targetType'];
    if (reports.some((r) => r.targetId === targetId && r.reporter.id === user.id)) {
      const result: ReportCreatedResult = { id: reports[0]!.id, status: 'PENDING', duplicate: true };
      return result;
    }
    const cat = cats.find((c) => c.id === targetId);
    const item: AdminReportItem = {
      id: `demo-report-new-${Date.now()}`,
      targetType,
      targetId,
      reason: String(body.reason ?? 'OTHER') as AdminReportItem['reason'],
      detail: typeof body.detail === 'string' ? body.detail : null,
      status: 'PENDING',
      createdAt: new Date().toISOString(),
      reporter: DEMO_PEERS[user.id] ?? DEMO_USER,
      targetTitle: cat?.name ?? null,
      targetPath: cat ? `/cats/${cat.id}` : '/',
      resolutionNote: null,
    };
    reports.unshift(item);
    const result: ReportCreatedResult = { id: item.id, status: 'PENDING', duplicate: false };
    return { status: 201, data: result };
  }

  /* ---- 短链 ---- */
  if (method === 'POST' && path === '/short-links') {
    const targetPath = typeof body.targetPath === 'string' ? body.targetPath : '/';
    const existing = [...shortLinks.entries()].find(([, v]) => v.targetPath === targetPath);
    if (existing) {
      const [code, value] = existing;
      const result: ShortLinkDto = { code, targetPath, url: `${window.location.origin}/s/${code}`, visitCount: value.visitCount };
      return result;
    }
    const code = Math.random().toString(36).slice(2, 9);
    shortLinks.set(code, { targetPath, title: typeof body.title === 'string' ? body.title : null, visitCount: 0 });
    const result: ShortLinkDto = { code, targetPath, url: `${window.location.origin}/s/${code}`, visitCount: 0 };
    return result;
  }
  if (method === 'GET' && /^\/short-links\/[^/]+$/.test(path)) {
    const code = path.slice('/short-links/'.length);
    const link = shortLinks.get(code);
    if (!link) notFound('链接不存在或已过期');
    link.visitCount += 1;
    return { targetPath: link.targetPath };
  }

  /* ---- 我的 ---- */
  if (method === 'GET' && path === '/me/cats') {
    const user = requireUser();
    const { page, pageSize } = pageOf(query);
    const mine = cats.filter((c) => c.createdById === user.id);
    const result: MyCatList = {
      items: mine.slice((page - 1) * pageSize, page * pageSize).map(myCatItem),
      page,
      pageSize,
      total: mine.length,
      hasMore: page * pageSize < mine.length,
    };
    return result;
  }
  if (method === 'GET' && path === '/me/follows') {
    const user = requireUser();
    const { page, pageSize } = pageOf(query);
    const mine = cats.filter((c) => followKey(c.id).has(user.id));
    const result: Paginated<FollowedCatItem> = {
      items: mine.slice((page - 1) * pageSize, page * pageSize).map(followedItem),
      page,
      pageSize,
      total: mine.length,
      hasMore: page * pageSize < mine.length,
    };
    return result;
  }

  /* ---- 通知 ---- */
  if (method === 'GET' && path === '/notifications') {
    requireUser();
    const { page, pageSize } = pageOf(query);
    const unreadOnly = query.unreadOnly === 'true';
    const rows = notifications.filter((n) => !unreadOnly || !n.readAt);
    const result: NotificationList = {
      items: rows.slice((page - 1) * pageSize, page * pageSize),
      unreadCount: notifications.filter((n) => !n.readAt).length,
      page,
      pageSize,
      total: rows.length,
      hasMore: page * pageSize < rows.length,
    };
    return result;
  }
  if (method === 'POST' && path === '/notifications/read-all') {
    requireUser();
    notifications = notifications.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() }));
    return { updated: notifications.length };
  }
  if (method === 'POST' && /^\/notifications\/[^/]+\/read$/.test(path)) {
    requireUser();
    const id = path.split('/')[2]!;
    const target = notifications.find((n) => n.id === id);
    if (!target) notFound('通知不存在');
    target.readAt = target.readAt ?? new Date().toISOString();
    return target;
  }

  /* ---- 后台 ---- */
  if (method === 'GET' && path === '/admin/reviews/cats') {
    requireUser();
    const { page, pageSize } = pageOf(query);
    const status = query.status ?? 'PENDING';
    const rows = cats.filter((c) => c.reviewStatus === status);
    return {
      items: rows.slice((page - 1) * pageSize, page * pageSize).map((c) => ({
        id: c.id,
        name: c.name,
        coverUrl: null,
        campusCode: c.campusCode,
        campusName: DEMO_CAMPUS_BY_CODE.get(c.campusCode)!.name,
        status: c.status,
        reviewStatus: c.reviewStatus,
        lat: c.lat,
        lng: c.lng,
        sightingCount: c.sightings.length,
        createdAt: c.createdAt,
        author: DEMO_PEERS[c.createdById] ?? DEMO_USER,
        lastNote: c.sightings[0]?.note ?? null,
      })),
      page,
      pageSize,
      total: rows.length,
      hasMore: page * pageSize < rows.length,
    };
  }
  if (method === 'GET' && path === '/admin/reviews/sightings') {
    requireUser();
    const { page, pageSize } = pageOf(query);
    const rows = cats.flatMap((c) =>
      c.sightings
        .filter((s) => s.reviewStatus === (query.status ?? 'PENDING'))
        .map((s) => ({ cat: c, s })),
    );
    return {
      items: rows.slice((page - 1) * pageSize, page * pageSize).map(({ cat, s }) => ({
        id: s.id,
        catId: cat.id,
        catName: cat.name,
        catReviewStatus: cat.reviewStatus,
        kind: s.kind,
        note: s.note,
        sightedAt: s.sightedAt,
        lat: s.lat,
        lng: s.lng,
        photos: s.photos,
        author: DEMO_PEERS[s.authorId] ?? DEMO_USER,
        reviewStatus: s.reviewStatus,
        createdAt: s.createdAt,
      })),
      page,
      pageSize,
      total: rows.length,
      hasMore: page * pageSize < rows.length,
    };
  }
  if (method === 'POST' && (path === '/admin/reviews/cats/batch' || path === '/admin/reviews/sightings/batch')) {
    requireUser();
    const ids = Array.isArray(body.ids) ? (body.ids as string[]) : [];
    const action = String(body.action ?? 'APPROVE');
    const next: ReviewStatus = action === 'APPROVE' ? 'APPROVED' : action === 'REJECT' ? 'REJECTED' : 'HIDDEN';
    let updated = 0;
    if (path.includes('/cats/')) {
      for (const cat of cats) {
        if (ids.includes(cat.id)) {
          cat.reviewStatus = next;
          cat.reviewNote = action === 'APPROVE' ? null : String(body.reason ?? '');
          updated += 1;
        }
      }
    } else {
      for (const cat of cats) {
        for (const s of cat.sightings) {
          if (ids.includes(s.id)) {
            s.reviewStatus = next;
            updated += 1;
          }
        }
      }
    }
    const result: ReviewBatchResult = { action: action as ReviewBatchResult['action'], updated, reason: typeof body.reason === 'string' ? body.reason : null };
    return result;
  }
  if (method === 'GET' && path === '/admin/users') {
    requireUser();
    const { page, pageSize } = pageOf(query);
    const users: AdminUserItem[] = Object.values(DEMO_PEERS).map((u) => ({
      id: u.id,
      displayName: u.displayName,
      avatarUrl: null,
      identifierMasked: u.id === DEMO_USER.id ? 'demo***@catmap.local' : `${u.displayName.slice(0, 2)}***`,
      role: u.id === DEMO_USER.id ? 'ADMIN' : 'USER',
      status: 'ACTIVE',
      studentNoVerified: u.studentNoVerified,
      enrollYear: u.enrollYear,
      banReason: null,
      bannedUntil: null,
      createdAt: u.createdAt,
      lastLoginAt: '2026-11-30T09:00:00.000Z',
      catCount: cats.filter((c) => c.createdById === u.id).length,
      sightingCount: cats.reduce((n, c) => n + c.sightings.filter((s) => s.authorId === u.id).length, 0),
      pendingCount: cats.filter((c) => c.createdById === u.id && c.reviewStatus === 'PENDING').length,
    }));
    return { items: users.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: users.length, hasMore: page * pageSize < users.length };
  }
  if (method === 'PATCH' && /^\/admin\/users\/[^/]+$/.test(path)) {
    requireUser();
    return DEMO_USER;
  }
  if (method === 'GET' && path === '/admin/stats') {
    requireUser();
    const byCampus = DEMO_CAMPUSES.map((campus) => {
      const list = cats.filter((c) => c.campusCode === campus.code && c.reviewStatus === 'APPROVED');
      const earTip = list.filter((c) => c.earTip).length;
      const claimed = list.filter((c) => c.earTip || c.neutered).length;
      return {
        campusCode: campus.code,
        campusName: campus.name,
        totalCats: list.length,
        earTipCats: earTip,
        claimedNeuteredCats: claimed,
        newCats30d: list.filter((c) => c.createdAt > '2026-11-01').length,
        newSightings30d: list.reduce((n, c) => n + c.sightings.filter((s) => s.sightedAt > '2026-11-01').length, 0),
        neuterRateByEarTip: list.length ? Number((earTip / list.length).toFixed(3)) : 0,
        neuterRateByClaim: list.length ? Number((claimed / list.length).toFixed(3)) : 0,
      };
    });
    const approved = cats.filter((c) => c.reviewStatus === 'APPROVED');
    const earTip = approved.filter((c) => c.earTip).length;
    const claimed = approved.filter((c) => c.earTip || c.neutered).length;
    const stats: AdminStats = {
      generatedAt: new Date().toISOString(),
      windowDays: Number(query.days ?? 30),
      totals: {
        cats: approved.length,
        sightings: approved.reduce((n, c) => n + c.sightings.length, 0),
        users: Object.keys(DEMO_PEERS).length,
        earTipCats: earTip,
        claimedNeuteredCats: claimed,
        newCats: 4,
        newSightings: 9,
        pendingCats: cats.filter((c) => c.reviewStatus === 'PENDING').length,
        pendingSightings: cats.reduce((n, c) => n + c.sightings.filter((s) => s.reviewStatus === 'PENDING').length, 0),
        neuterRateByEarTip: approved.length ? Number((earTip / approved.length).toFixed(3)) : 0,
        neuterRateByClaim: approved.length ? Number((claimed / approved.length).toFixed(3)) : 0,
      },
      campuses: byCampus,
    };
    return stats;
  }
  if (method === 'GET' && path === '/admin/reports') {
    requireUser();
    const { page, pageSize } = pageOf(query);
    const rows = query.status ? reports.filter((r) => r.status === query.status) : reports;
    return { items: rows.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: rows.length, hasMore: page * pageSize < rows.length };
  }
  if (method === 'PATCH' && /^\/admin\/reports\/[^/]+$/.test(path)) {
    requireUser();
    const id = path.split('/')[3]!;
    const item = reports.find((r) => r.id === id);
    if (!item) notFound('举报不存在');
    item.status = String(body.status ?? 'RESOLVED') as AdminReportItem['status'];
    item.resolutionNote = typeof body.note === 'string' ? body.note : null;
    if (body.hideTarget === true) {
      const cat = cats.find((c) => c.id === item.targetId);
      if (cat) {
        cat.reviewStatus = 'HIDDEN';
        cat.reviewNote = item.resolutionNote;
      }
    }
    return item;
  }

  return notFound(`演示模式还没有实现这个接口：${method} ${path}`);
}

/* ------------------------------------------------ adapter 入口 */

/** 不需要登录就能访问的接口（与真实后端的 optionalAuth 对应） */
const OPEN_PATHS: Array<[string, RegExp]> = [
  ['GET', /^\/config$/],
  ['GET', /^\/campuses/],
  ['GET', /^\/cats$/],
  ['GET', /^\/cats\/map$/],
  ['GET', /^\/cats\/[^/]+$/],
  ['GET', /^\/cats\/[^/]+\/comments$/],
  ['GET', /^\/sightings\/[^/]+\/comments$/],
  ['GET', /^\/short-links\/[^/]+$/],
  ['POST', /^\/auth\/(login|register|refresh|logout)$/],
];

function isOpen(method: string, path: string): boolean {
  return OPEN_PATHS.some(([m, re]) => m === method && re.test(path));
}

/** 上传接口需要 FormData 本体，单独走一条分支 */
function handleMedia(form: FormData): { status: number; data: UploadedMedia } {
  const file = form.get('file');
  if (!(file instanceof File)) fail(400, 'VALIDATION_FAILED', '请选择要上传的图片');
  const url = URL.createObjectURL(file);
  const media: MediaDto = { id: `demo-media-${Date.now()}`, url, thumbUrl: url, width: 0, height: 0 };
  mediaById.set(media.id, media);
  return { status: 201, data: { media, originalSizeBytes: file.size, compressedSizeBytes: file.size } };
}

export const demoAdapter: AxiosAdapter = async (config) => {
  const base = config.baseURL ?? '';
  const rawUrl = config.url ?? '';
  const url = base && rawUrl.startsWith(base) ? rawUrl.slice(base.length) : rawUrl;
  const path = url.split('?')[0] ?? '/';
  const method = (config.method ?? 'GET').toUpperCase();

  // 刷新页面后 localStorage 里还有 token：演示模式直接认成演示账号
  if (method === 'GET' && path === '/auth/me' && !currentUser) {
    const header = config.headers?.get?.('Authorization') ?? config.headers?.Authorization;
    if (header) currentUser = DEMO_USER;
  }

  if (config.data instanceof FormData) {
    const res = handleMedia(config.data);
    return ok(res.data, res.status);
  }

  if (!isOpen(method, path) && !currentUser) {
    fail(401, 'UNAUTHORIZED', '请先登录');
  }

  const body: Record<string, unknown> =
    typeof config.data === 'string'
      ? (JSON.parse(config.data) as Record<string, unknown>)
      : ((config.data as Record<string, unknown> | undefined) ?? {});

  const result = handle({ method, path, query: readQuery(url, config.params), body });

  if (result && typeof result === 'object' && 'status' in result && 'data' in result) {
    const wrapped = result as { status: number; data: unknown };
    return ok(wrapped.data, wrapped.status);
  }
  return ok(result);
};
