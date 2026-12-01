import type { Prisma } from '@prisma/client';
import type { CatListQuery, CatMapQuery, Paginated } from '@catmap/shared';
import { LIMITS } from '@catmap/shared';
import { prisma } from '../../lib/prisma';
import { ApiError } from '../../lib/api-error';
import { bboxWhere, haversineMeters, toNumber } from '../../lib/geo';
import {
  anonymousViewer,
  toCatDetail,
  toCatMapPoint,
  toSightingTimelineItem,
  type Viewer,
} from '../../serializers/cat';
import { env } from '../../env';
import { shanghaiToday } from '../../lib/time';

/** 地图/列表都要用到的固定条件：只公开未删除且审核通过的内容 */
function baseWhere(viewer: Viewer): Prisma.CatWhereInput {
  void viewer;
  return { deletedAt: null, reviewStatus: 'APPROVED' };
}

/** 把查询参数翻译成 Prisma where；校区按业务码过滤，不暴露内部 id */
function buildWhere(query: CatMapQuery, viewer: Viewer): Prisma.CatWhereInput {
  return {
    ...baseWhere(viewer),
    ...(query.campusCode ? { campus: { code: query.campusCode } } : {}),
    ...(query.status && query.status.length > 0 ? { status: { in: query.status } } : {}),
    ...(query.coatColor && query.coatColor.length > 0
      ? { coatColor: { in: query.coatColor } }
      : {}),
    ...bboxWhere(query.bbox),
  };
}

/** 地图点查询用的 include：只要校区与"最近一次有照片的观测"的第一张图 */
const mapInclude = {
  campus: { select: { code: true, name: true } },
  sightings: {
    where: { deletedAt: null, reviewStatus: 'APPROVED' as const },
    orderBy: { sightedAt: 'desc' as const },
    take: 1,
    select: {
      media: {
        orderBy: { sortOrder: 'asc' as const },
        take: 1,
        select: { media: { select: { id: true, url: true, thumbUrl: true, width: true, height: true } } },
      },
    },
  },
};

/** 访客开关：运营可以要求"只看地图也必须登录"（默认关闭，需求要求访客可浏览） */
function assertCanView(viewer: Viewer): void {
  if (env.REQUIRE_LOGIN_TO_VIEW && !viewer.userId) {
    throw new ApiError('UNAUTHORIZED', '请先登录后再查看地图');
  }
}

/**
 * 地图视野内的猫。
 *
 * 上限 mapMaxPoints（默认 500）：手机端一次渲染上千个 marker 会卡到不能滑动，
 * 超量时按 lastSeenAt 取最近的 500 只，并告诉前端"被截断了"。
 */
export async function listCatsInViewport(
  query: CatMapQuery,
  viewer: Viewer = anonymousViewer,
): Promise<{ items: ReturnType<typeof toCatMapPoint>[]; truncated: boolean }> {
  assertCanView(viewer);

  const rows = await prisma.cat.findMany({
    where: buildWhere(query, viewer),
    include: mapInclude,
    orderBy: { lastSeenAt: 'desc' },
    take: LIMITS.mapMaxPoints + 1, // 多取 1 条用来判断是否被截断
  });

  const truncated = rows.length > LIMITS.mapMaxPoints;
  const visible = truncated ? rows.slice(0, LIMITS.mapMaxPoints) : rows;

  const items = visible.map((cat) => {
    const distance =
      query.lat !== undefined && query.lng !== undefined
        ? haversineMeters(
            { lat: query.lat, lng: query.lng },
            { lat: toNumber(cat.lat), lng: toNumber(cat.lng) },
          )
        : null;
    return toCatMapPoint(cat, viewer, distance);
  });

  return { items, truncated };
}

/**
 * 列表视图（分页）。
 *
 * 两种排序的实现取舍：
 * - latest：直接让数据库 orderBy + count，翻到第几页都稳定；
 * - distance：经纬度距离在 Prisma 里没法排序（Decimal 上做不了三角运算），
 *   所以先按筛选条件取最多 500 个候选，在 Node 里算 haversine 再切页。
 *   校园场景下单校区很少超过 500 只，这个上限是可接受的；真到了要分页排序的规模，
 *   再换成 `ORDER BY geom <-> ST_MakePoint(...)` 的 $queryRaw 实现。
 */
export async function listCats(
  query: CatListQuery,
  viewer: Viewer = anonymousViewer,
): Promise<Paginated<ReturnType<typeof toCatMapPoint>>> {
  assertCanView(viewer);
  const where = buildWhere(query, viewer);

  if (query.sort === 'latest') {
    const [total, rows] = await Promise.all([
      prisma.cat.count({ where }),
      prisma.cat.findMany({
        where,
        include: mapInclude,
        orderBy: [{ lastSeenAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return {
      items: rows.map((cat) => toCatMapPoint(cat, viewer, null)),
      page: query.page,
      pageSize: query.pageSize,
      total,
      hasMore: query.page * query.pageSize < total,
    };
  }

  // distance：候选集上限与地图一致
  const rows = await prisma.cat.findMany({
    where,
    include: mapInclude,
    take: LIMITS.mapMaxPoints,
  });
  const origin = { lat: query.lat!, lng: query.lng! };
  const withDistance = rows
    .map((cat) => ({
      cat,
      distance: haversineMeters(origin, { lat: toNumber(cat.lat), lng: toNumber(cat.lng) }),
    }))
    .sort((a, b) => a.distance - b.distance);

  const start = (query.page - 1) * query.pageSize;
  const slice = withDistance.slice(start, start + query.pageSize);

  return {
    items: slice.map(({ cat, distance }) => toCatMapPoint(cat, viewer, distance)),
    page: query.page,
    pageSize: query.pageSize,
    total: withDistance.length,
    hasMore: start + slice.length < withDistance.length,
  };
}

/**
 * 观测时间线。
 * 访客只看已过审的；作者本人额外能看到自己待审/被拒的（否则"我提交完就不见了"）。
 */
function timelineWhere(catId: string, viewer: Viewer): Prisma.SightingWhereInput {
  if (!viewer.userId) {
    return { catId, deletedAt: null, reviewStatus: 'APPROVED' };
  }
  return {
    catId,
    deletedAt: null,
    OR: [
      { reviewStatus: 'APPROVED' },
      { userId: viewer.userId, reviewStatus: { in: ['PENDING', 'REJECTED'] } },
    ],
  };
}

/** 猫档案详情 + 时间线第一页 */
export async function getCatDetail(
  catId: string,
  viewer: Viewer = anonymousViewer,
  page = 1,
  pageSize: number = LIMITS.pageSizeDefault,
) {
  assertCanView(viewer);

  const cat = await prisma.cat.findFirst({
    where: { id: catId, deletedAt: null },
    include: {
      campus: { select: { code: true, name: true } },
      createdBy: {
        select: {
          id: true,
          displayName: true,
          avatarUrl: true,
          studentNoVerified: true,
          enrollYear: true,
          createdAt: true,
        },
      },
      // 只用来挑相册：最近几次有照片的观测
      sightings: {
        where: { deletedAt: null, media: { some: {} } },
        orderBy: { sightedAt: 'desc' },
        take: 3,
        include: {
          media: {
            orderBy: { sortOrder: 'asc' },
            include: {
              media: { select: { id: true, url: true, thumbUrl: true, width: true, height: true } },
            },
          },
        },
      },
    },
  });

  if (!cat) throw ApiError.notFound('这只猫的档案不存在或已被删除');

  // 未过审的猫：只有作者本人与管理员能打开（分享出去的链接不泄露待审内容）
  const visible =
    cat.reviewStatus === 'APPROVED' ||
    (cat.reviewStatus !== 'HIDDEN' &&
      viewer.userId !== null &&
      (viewer.userId === cat.createdById || viewer.role === 'ADMIN'));
  if (!visible) throw ApiError.notFound('这只猫的档案不存在或已被删除');

  const where = timelineWhere(catId, viewer);
  const [total, rows, liked, followed, checkedIn] = await Promise.all([
    prisma.sighting.count({ where }),
    prisma.sighting.findMany({
      where,
      orderBy: [{ sightedAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        media: {
          orderBy: { sortOrder: 'asc' },
          include: {
            media: { select: { id: true, url: true, thumbUrl: true, width: true, height: true } },
          },
        },
        user: {
          select: {
            id: true,
            displayName: true,
            avatarUrl: true,
            studentNoVerified: true,
            enrollYear: true,
            createdAt: true,
          },
        },
      },
    }),
    viewer.userId
      ? prisma.catLike.findUnique({
          where: { catId_userId: { catId, userId: viewer.userId } },
          select: { id: true },
        })
      : Promise.resolve(null),
    viewer.userId
      ? prisma.catFollow.findUnique({
          where: { catId_userId: { catId, userId: viewer.userId } },
          select: { id: true },
        })
      : Promise.resolve(null),
    // 今天是否已经打过卡：按钮据此变成「今天已打卡」
    viewer.userId
      ? prisma.sighting.findFirst({
          where: {
            catId,
            userId: viewer.userId,
            kind: 'CHECKIN',
            checkinDate: shanghaiToday(),
            deletedAt: null,
          },
          select: { id: true },
        })
      : Promise.resolve(null),
  ]);

  return toCatDetail({
    cat,
    viewer,
    sightings: rows.map((row) => toSightingTimelineItem(row, viewer)),
    sightingsTotal: total,
    page,
    pageSize,
    liked: Boolean(liked),
    followed: Boolean(followed),
    checkedInToday: Boolean(checkedIn),
  });
}
