import type { CampusCode, Prisma } from '@prisma/client';
import { canEditContent, shouldExposeExactLocation } from '@catmap/shared';
import type {
  CatDetail,
  CatMapPoint,
  MediaDto,
  SightingTimelineItem,
  UserPublic,
} from '@catmap/shared';
import { toNumber } from '../lib/geo';
import { toUserPublic } from './user';

/** 当前浏览者（访客 = 两个字段都为空） */
export interface Viewer {
  userId: string | null;
  role: 'USER' | 'ADMIN' | null;
}

export const anonymousViewer: Viewer = { userId: null, role: null };

/** Prisma Decimal / number / string 都接受（不同查询路径返回的类型不同） */
type Coord = Prisma.Decimal | number | string;

/** 只依赖真正用到的字段，避免把每个查询的 include 形状都写死成一个大类型 */
export interface MediaLike {
  id: string;
  url: string;
  thumbUrl: string | null;
  width: number | null;
  height: number | null;
}

export interface MediaLinkLike {
  media: MediaLike;
  sortOrder?: number;
}

export interface PublicUserLike {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  studentNoVerified: boolean;
  enrollYear: number | null;
  createdAt: Date;
}

export interface SightingLike {
  id: string;
  userId: string;
  kind: SightingTimelineItem['kind'];
  note: string | null;
  sightedAt: Date;
  createdAt: Date;
  lat: Coord | null;
  lng: Coord | null;
  observedHealth: SightingTimelineItem['observedHealth'];
  observedNeutered: boolean | null;
  observedEarTip: boolean | null;
  reviewStatus: SightingTimelineItem['reviewStatus'];
  likeCount: number;
  commentCount: number;
  media: MediaLinkLike[];
  user?: PublicUserLike;
}

export interface CatLike {
  id: string;
  name: string | null;
  description: string | null;
  campusId: string;
  createdById: string;
  status: CatMapPoint['status'];
  sex: CatMapPoint['sex'];
  coatColor: CatMapPoint['coatColor'];
  health: CatDetail['health'];
  temperament: CatDetail['temperament'];
  neutered: boolean;
  earTip: boolean;
  isMissing: boolean;
  isDeceased: boolean;
  activeTime: string | null;
  locationPrivacy: CatDetail['locationPrivacy'];
  lat: Coord;
  lng: Coord;
  fuzzyLat: Coord;
  fuzzyLng: Coord;
  likeCount: number;
  followCount: number;
  commentCount: number;
  sightingCount: number;
  lastSeenAt: Date;
  createdAt: Date;
  reviewStatus: CatDetail['reviewStatus'];
  reviewNote: string | null;
  campus: { code: CampusCode; name: string };
  createdBy?: PublicUserLike;
  /** 地图查询只取最近一条有图的观测；详情查询取最近几条 */
  sightings?: { media: MediaLinkLike[]; sightedAt?: Date }[];
}

/**
 * 决定「给这个浏览者哪一套坐标」。
 *
 * 这是隐私需求唯一的落点：地图点、详情坐标都从这里取，不允许任何接口自己判断，
 * 否则总有一天某个新接口会原样吐出精确坐标。
 */
function pickCoords(
  row: Pick<CatLike, 'lat' | 'lng' | 'fuzzyLat' | 'fuzzyLng' | 'locationPrivacy' | 'createdById'>,
  viewer: Viewer,
): { lat: number; lng: number; locationFuzzy: boolean } {
  const isAuthenticated = Boolean(viewer.userId);
  const isOwnerOrAdmin = Boolean(
    viewer.userId && (viewer.userId === row.createdById || viewer.role === 'ADMIN'),
  );
  const exact = shouldExposeExactLocation({
    locationPrivacy: row.locationPrivacy,
    isAuthenticated,
    isOwnerOrAdmin,
  });
  return exact
    ? { lat: toNumber(row.lat), lng: toNumber(row.lng), locationFuzzy: false }
    : { lat: toNumber(row.fuzzyLat), lng: toNumber(row.fuzzyLng), locationFuzzy: true };
}

export function toMediaDto(media: MediaLike): MediaDto {
  return {
    id: media.id,
    url: media.url,
    thumbUrl: media.thumbUrl,
    width: media.width ?? 0,
    height: media.height ?? 0,
  };
}

/** 观测 → 素材列表（按 sortOrder 排好，封面取第一张） */
export function sightingPhotos(sighting: { media: MediaLinkLike[] }): MediaDto[] {
  return [...sighting.media]
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map((link) => toMediaDto(link.media));
}

/** 观测 → 时间线条目；访客拿不到观测级坐标（下发 null） */
export function toSightingTimelineItem(sighting: SightingLike, viewer: Viewer): SightingTimelineItem {
  const isAuthenticated = Boolean(viewer.userId);
  const isOwnerOrAdmin = Boolean(
    viewer.userId && (viewer.userId === sighting.userId || viewer.role === 'ADMIN'),
  );
  // 观测级坐标比猫档案更敏感：访客一律拿不到，连模糊点都不给（模糊点用猫档案的）
  const canSeeCoords = isAuthenticated || isOwnerOrAdmin;
  const hasCoords = sighting.lat !== null && sighting.lng !== null;
  const author: UserPublic = sighting.user
    ? toUserPublic(sighting.user)
    : {
        id: sighting.userId,
        displayName: '未知用户',
        avatarUrl: null,
        studentNoVerified: false,
        enrollYear: null,
        createdAt: sighting.createdAt.toISOString(),
      };

  return {
    id: sighting.id,
    kind: sighting.kind,
    note: sighting.note,
    sightedAt: sighting.sightedAt.toISOString(),
    createdAt: sighting.createdAt.toISOString(),
    lat: canSeeCoords && hasCoords ? toNumber(sighting.lat as Coord) : null,
    lng: canSeeCoords && hasCoords ? toNumber(sighting.lng as Coord) : null,
    locationFuzzy: !canSeeCoords && hasCoords,
    photos: sightingPhotos(sighting),
    observedHealth: sighting.observedHealth,
    observedNeutered: sighting.observedNeutered,
    observedEarTip: sighting.observedEarTip,
    author,
    reviewStatus: sighting.reviewStatus,
    likeCount: sighting.likeCount,
    commentCount: sighting.commentCount,
    // 前端据此决定是否显示「编辑/删除」入口；权限判断只在服务端做一次，前端不自己推
    canEdit: canEditContent({
      ownerId: sighting.userId,
      viewerId: viewer.userId,
      viewerRole: viewer.role,
    }),
  };
}

/** 猫档案 → 地图点 */
export function toCatMapPoint(
  cat: CatLike,
  viewer: Viewer,
  distanceM: number | null = null,
): CatMapPoint {
  const coords = pickCoords(cat, viewer);
  const coverSighting = cat.sightings?.[0];
  const cover = coverSighting ? sightingPhotos(coverSighting)[0] : undefined;

  return {
    id: cat.id,
    name: cat.name,
    campusCode: cat.campus.code,
    campusName: cat.campus.name,
    status: cat.status,
    coatColor: cat.coatColor,
    sex: cat.sex,
    neutered: cat.neutered,
    earTip: cat.earTip,
    coverUrl: cover ? (cover.thumbUrl ?? cover.url) : null,
    sightingCount: cat.sightingCount,
    likeCount: cat.likeCount,
    followCount: cat.followCount,
    lastSeenAt: cat.lastSeenAt.toISOString(),
    lat: coords.lat,
    lng: coords.lng,
    locationFuzzy: coords.locationFuzzy,
    distanceM: distanceM === null ? null : Math.round(distanceM),
  };
}

/** 猫档案 → 详情页 */
export function toCatDetail(args: {
  cat: CatLike & { createdBy: PublicUserLike };
  viewer: Viewer;
  sightings: SightingTimelineItem[];
  sightingsTotal: number;
  page: number;
  pageSize: number;
  liked: boolean;
  followed: boolean;
  checkedInToday: boolean;
}): CatDetail {
  const { cat, viewer } = args;
  const coords = pickCoords(cat, viewer);
  // 相册取「最近一次有照片的观测」，最多 9 张（与上传上限一致）
  const latestWithPhotos = (cat.sightings ?? []).find((s) => s.media.length > 0);
  const photos = latestWithPhotos ? sightingPhotos(latestWithPhotos).slice(0, 9) : [];

  return {
    id: cat.id,
    name: cat.name,
    description: cat.description,
    reviewStatus: cat.reviewStatus,
    reviewNote: cat.reviewNote ?? null,
    campusCode: cat.campus.code,
    campusName: cat.campus.name,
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
    locationFuzzy: coords.locationFuzzy,
    photos,
    likeCount: cat.likeCount,
    followCount: cat.followCount,
    commentCount: cat.commentCount,
    sightingCount: cat.sightingCount,
    lastSeenAt: cat.lastSeenAt.toISOString(),
    createdAt: cat.createdAt.toISOString(),
    createdBy: toUserPublic(cat.createdBy),
    canEdit: canEditContent({
      ownerId: cat.createdById,
      viewerId: viewer.userId,
      viewerRole: viewer.role,
    }),
    liked: args.liked,
    followed: args.followed,
    checkedInToday: args.checkedInToday,
    sightings: {
      items: args.sightings,
      page: args.page,
      pageSize: args.pageSize,
      total: args.sightingsTotal,
      // 由 total 与当前页推出，避免前端自己算错
      hasMore: args.page * args.pageSize < args.sightingsTotal,
    },
  };
}
