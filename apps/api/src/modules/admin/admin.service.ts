import { Prisma, type CatStatus, type CampusCode, type ReviewStatus } from '@prisma/client';
import type {
  AdminCatReviewItem,
  AdminSightingReviewItem,
  AdminStats,
  AdminUserItem,
  BatchReviewPayload,
  CampusStats,
  Paginated,
  ReviewBatchResult,
  UserSelf,
} from '@catmap/shared';
import type { AdminUpdateUserInput } from '@catmap/shared';
import { CAMPUS_META } from '@catmap/shared';
import { ApiError } from '../../lib/api-error';
import { countsById, maskIdentifier, ratio, windowStart } from '../../lib/stats';
import { prisma } from '../../lib/prisma';
import { revokeAllForUser } from '../../lib/refresh-tokens';
import { toMediaDto } from '../../serializers/cat';
import { toUserPublic, toUserSelf, type PublicUserRow } from '../../serializers/user';
import { refreshCatAggregates } from '../cats/cats.write.service';
import { pushNotifications } from '../notifications/notifications.service';

const authorSelect = {
  id: true,
  displayName: true,
  avatarUrl: true,
  studentNoVerified: true,
  enrollYear: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

const catReviewInclude = {
  campus: { select: { code: true, name: true } },
  createdBy: { select: authorSelect },
  // 审核时最重要的一张图 + 最近一条备注
  sightings: {
    where: { deletedAt: null },
    orderBy: [{ sightedAt: 'desc' }],
    take: 1,
    include: {
      media: { orderBy: { sortOrder: 'asc' }, take: 1, include: { media: true } },
    },
  },
} satisfies Prisma.CatInclude;

const sightingReviewInclude = {
  cat: { select: { id: true, name: true, reviewStatus: true } },
  user: { select: authorSelect },
  media: { orderBy: { sortOrder: 'asc' }, include: { media: true } },
} satisfies Prisma.SightingInclude;

type CatReviewRow = Prisma.CatGetPayload<{ include: typeof catReviewInclude }>;
type SightingReviewRow = Prisma.SightingGetPayload<{ include: typeof sightingReviewInclude }>;

export interface ReviewQuery {
  page: number;
  pageSize: number;
  status: ReviewStatus;
  campusCode?: CampusCode;
}

function paged<T>(items: T[], page: number, pageSize: number, total: number): Paginated<T> {
  return { items, page, pageSize, total, hasMore: page * pageSize < total };
}

/* ------------------------------------------------------------ 审核队列 */

function toAdminCatReviewItem(cat: CatReviewRow): AdminCatReviewItem {
  const latest = cat.sightings[0] ?? null;
  const cover = latest?.media[0]?.media ?? null;
  return {
    id: cat.id,
    name: cat.name,
    coverUrl: cover ? (cover.thumbUrl ?? cover.url) : null,
    campusCode: cat.campus.code as CampusCode,
    campusName: cat.campus.name,
    status: cat.status as CatStatus,
    reviewStatus: cat.reviewStatus as ReviewStatus,
    lat: Number(cat.lat),
    lng: Number(cat.lng),
    sightingCount: cat.sightingCount,
    createdAt: cat.createdAt.toISOString(),
    author: toUserPublic(cat.createdBy as PublicUserRow),
    lastNote: latest?.note ?? null,
  };
}

export async function listCatReviews(query: ReviewQuery): Promise<Paginated<AdminCatReviewItem>> {
  const where: Prisma.CatWhereInput = {
    deletedAt: null,
    reviewStatus: query.status,
    ...(query.campusCode ? { campus: { code: query.campusCode } } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.cat.findMany({
      where,
      // 待审时按提交时间正序：先来先审，避免老的永远压在最下面
      orderBy: { createdAt: query.status === 'PENDING' ? 'asc' : 'desc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: catReviewInclude,
    }),
    prisma.cat.count({ where }),
  ]);

  return paged(rows.map(toAdminCatReviewItem), query.page, query.pageSize, total);
}

function toAdminSightingReviewItem(sighting: SightingReviewRow): AdminSightingReviewItem {
  return {
    id: sighting.id,
    catId: sighting.catId,
    catName: sighting.cat.name,
    catReviewStatus: sighting.cat.reviewStatus as ReviewStatus,
    kind: sighting.kind,
    note: sighting.note,
    sightedAt: sighting.sightedAt.toISOString(),
    lat: sighting.lat === null ? null : Number(sighting.lat),
    lng: sighting.lng === null ? null : Number(sighting.lng),
    photos: sighting.media.map((link) => toMediaDto(link.media)),
    author: toUserPublic(sighting.user as PublicUserRow),
    reviewStatus: sighting.reviewStatus as ReviewStatus,
    createdAt: sighting.createdAt.toISOString(),
  };
}

export async function listSightingReviews(
  query: ReviewQuery & { kind?: 'OBSERVATION' | 'CHECKIN' },
): Promise<Paginated<AdminSightingReviewItem>> {
  const where: Prisma.SightingWhereInput = {
    deletedAt: null,
    reviewStatus: query.status,
    ...(query.kind ? { kind: query.kind } : {}),
    ...(query.campusCode ? { cat: { campus: { code: query.campusCode } } } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.sighting.findMany({
      where,
      orderBy: { createdAt: query.status === 'PENDING' ? 'asc' : 'desc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: sightingReviewInclude,
    }),
    prisma.sighting.count({ where }),
  ]);

  return paged(rows.map(toAdminSightingReviewItem), query.page, query.pageSize, total);
}

/* ------------------------------------------------------------ 批量审核 */

function nextStatusOf(action: BatchReviewPayload['action']): ReviewStatus {
  if (action === 'APPROVE') return 'APPROVED';
  if (action === 'REJECT') return 'REJECTED';
  return 'HIDDEN';
}

/**
 * 批量审核猫档案。
 *
 * 两点刻意的设计：
 *  1. 审核猫档案时**连带处理它还在待审的观测** —— 否则会出现
 *     「地图上有猫、点进去时间线是空的」，也会让同一批照片在观测队列里
 *     被重复审一遍。
 *  2. 状态变更后用 refreshCatAggregates 重算 lastSeenAt / sightingCount，
 *     因为这两个冗余字段只统计已过审观测。
 */
export async function batchReviewCats(
  actorId: string,
  payload: BatchReviewPayload,
): Promise<ReviewBatchResult> {
  const cats = await prisma.cat.findMany({
    where: { id: { in: payload.ids }, deletedAt: null },
    select: { id: true, name: true, createdById: true, lastSeenAt: true },
  });
  if (cats.length === 0) throw ApiError.notFound('没有找到要处理的猫档案');

  const next = nextStatusOf(payload.action);
  const reason = payload.reason ?? null;

  await prisma.$transaction(async (tx) => {
    await tx.cat.updateMany({
      where: { id: { in: cats.map((c) => c.id) } },
      data: { reviewStatus: next, reviewNote: payload.action === 'APPROVE' ? null : reason },
    });

    const pendingSightings = await tx.sighting.findMany({
      where: { catId: { in: cats.map((c) => c.id) }, deletedAt: null, reviewStatus: 'PENDING' },
      select: { id: true },
    });
    if (pendingSightings.length > 0) {
      await tx.sighting.updateMany({
        where: { id: { in: pendingSightings.map((s) => s.id) } },
        data: { reviewStatus: next },
      });
    }

    for (const cat of cats) {
      await refreshCatAggregates(tx, cat.id, cat.lastSeenAt);
    }

    await pushNotifications(
      tx,
      cats.map((cat) => ({
        userId: cat.createdById,
        type:
          payload.action === 'APPROVE'
            ? ('CAT_APPROVED' as const)
            : payload.action === 'REJECT'
              ? ('CAT_REJECTED' as const)
              : ('SYSTEM' as const),
        title:
          payload.action === 'APPROVE'
            ? '猫档案审核通过'
            : payload.action === 'REJECT'
              ? '猫档案未通过审核'
              : '猫档案已被下架',
        body:
          payload.action === 'APPROVE'
            ? `「${cat.name ?? '未命名'}」已经出现在地图上了`
            : (reason ?? '内容不符合社区规范'),
        linkPath: `/cats/${cat.id}`,
      })),
    );

    await tx.auditLog.create({
      data: {
        actorId,
        action: `ADMIN_REVIEW_CATS_${payload.action}`,
        targetType: 'CAT',
        targetId: cats.length === 1 ? cats[0]!.id : null,
        metadata: { ids: cats.map((c) => c.id), action: payload.action, reason },
      },
    });
  });

  return { action: payload.action, updated: cats.length, reason };
}

/** 批量审核观测（单个下架也走这里，传一条即可） */
export async function batchReviewSightings(
  actorId: string,
  payload: BatchReviewPayload,
): Promise<ReviewBatchResult> {
  const sightings = await prisma.sighting.findMany({
    where: { id: { in: payload.ids }, deletedAt: null },
    select: { id: true, catId: true, userId: true, kind: true, cat: { select: { lastSeenAt: true } } },
  });
  if (sightings.length === 0) throw ApiError.notFound('没有找到要处理的观测');

  const next = nextStatusOf(payload.action);
  const reason = payload.reason ?? null;
  const catIds = [...new Set(sightings.map((s) => s.catId))];

  await prisma.$transaction(async (tx) => {
    await tx.sighting.updateMany({
      where: { id: { in: sightings.map((s) => s.id) } },
      data: { reviewStatus: next, reviewNote: payload.action === 'APPROVE' ? null : reason },
    });

    for (const catId of catIds) {
      const cat = await tx.cat.findUnique({ where: { id: catId }, select: { lastSeenAt: true } });
      await refreshCatAggregates(tx, catId, cat?.lastSeenAt ?? new Date());
    }

    await pushNotifications(
      tx,
      sightings.map((s) => ({
        userId: s.userId,
        type:
          payload.action === 'APPROVE'
            ? ('SIGHTING_APPROVED' as const)
            : payload.action === 'REJECT'
              ? ('SIGHTING_REJECTED' as const)
              : ('SYSTEM' as const),
        title:
          payload.action === 'APPROVE'
            ? '观测记录已公开'
            : payload.action === 'REJECT'
              ? '观测记录未通过审核'
              : '观测记录已被下架',
        body:
          payload.action === 'APPROVE'
            ? '你提交的观测已经可以在档案里看到了'
            : (reason ?? '内容不符合社区规范'),
        linkPath: `/cats/${s.catId}`,
      })),
    );

    await tx.auditLog.create({
      data: {
        actorId,
        action: `ADMIN_REVIEW_SIGHTINGS_${payload.action}`,
        targetType: 'SIGHTING',
        targetId: sightings.length === 1 ? sightings[0]!.id : null,
        metadata: { ids: sightings.map((s) => s.id), action: payload.action, reason },
      },
    });
  });

  return { action: payload.action, updated: sightings.length, reason };
}

/* ------------------------------------------------------------ 用户管理 */

export interface AdminUsersQuery {
  page: number;
  pageSize: number;
  q?: string;
  status?: 'ACTIVE' | 'BANNED' | 'DELETED';
  role?: 'USER' | 'ADMIN';
}

export async function listUsers(query: AdminUsersQuery): Promise<Paginated<AdminUserItem>> {
  const where: Prisma.UserWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.role ? { role: query.role } : {}),
    ...(query.q
      ? {
          OR: [
            { displayName: { contains: query.q, mode: 'insensitive' } },
            { email: { contains: query.q, mode: 'insensitive' } },
            { phone: { contains: query.q } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: {
        id: true,
        displayName: true,
        avatarUrl: true,
        email: true,
        phone: true,
        identifier: true,
        role: true,
        status: true,
        studentNoVerified: true,
        enrollYear: true,
        banReason: true,
        bannedUntil: true,
        createdAt: true,
        lastLoginAt: true,
      },
    }),
    prisma.user.count({ where }),
  ]);

  const ids = rows.map((r) => r.id);
  const [catCounts, sightingCounts, pendingCats, pendingSightings] = await Promise.all([
    prisma.cat.groupBy({
      by: ['createdById'],
      where: { createdById: { in: ids }, deletedAt: null },
      _count: { _all: true },
    }),
    prisma.sighting.groupBy({
      by: ['userId'],
      where: { userId: { in: ids }, deletedAt: null },
      _count: { _all: true },
    }),
    prisma.cat.groupBy({
      by: ['createdById'],
      where: { createdById: { in: ids }, deletedAt: null, reviewStatus: 'PENDING' },
      _count: { _all: true },
    }),
    prisma.sighting.groupBy({
      by: ['userId'],
      where: { userId: { in: ids }, deletedAt: null, reviewStatus: 'PENDING' },
      _count: { _all: true },
    }),
  ]);

  const catMap = countsById(catCounts.map((r) => ({ id: r.createdById, _count: r._count })));
  const sightingMap = countsById(sightingCounts.map((r) => ({ id: r.userId, _count: r._count })));
  const pendingCatMap = countsById(pendingCats.map((r) => ({ id: r.createdById, _count: r._count })));
  const pendingSightingMap = countsById(
    pendingSightings.map((r) => ({ id: r.userId, _count: r._count })),
  );

  const items: AdminUserItem[] = rows.map((row) => ({
    id: row.id,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    // 优先展示邮箱/手机（管理员搜索时更容易对上号），都没有再退回归一化标识
    identifierMasked: maskIdentifier(row.email ?? row.phone ?? row.identifier),
    role: row.role,
    status: row.status,
    studentNoVerified: row.studentNoVerified,
    enrollYear: row.enrollYear,
    banReason: row.banReason,
    bannedUntil: row.bannedUntil ? row.bannedUntil.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
    catCount: catMap[row.id] ?? 0,
    sightingCount: sightingMap[row.id] ?? 0,
    pendingCount: (pendingCatMap[row.id] ?? 0) + (pendingSightingMap[row.id] ?? 0),
  }));

  return paged(items, query.page, query.pageSize, total);
}

export async function adminUpdateUser(
  actorId: string,
  userId: string,
  input: AdminUpdateUserInput,
): Promise<UserSelf> {
  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target || target.deletedAt) throw ApiError.notFound('用户不存在');

  // 管理员不能把自己降级或封禁：否则一次误操作就没人能进后台了
  if (userId === actorId && input.role && input.role !== 'ADMIN') {
    throw ApiError.forbidden('不能取消自己的管理员权限');
  }
  if (userId === actorId && input.status === 'BANNED') {
    throw ApiError.forbidden('不能封禁自己');
  }

  const banReason = input.banReason?.trim() ? input.banReason.trim() : target.banReason;
  if (input.status === 'BANNED' && !banReason) {
    throw ApiError.badRequest('封禁必须填写理由');
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(input.role ? { role: input.role } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(input.studentNoVerified !== undefined
        ? { studentNoVerified: input.studentNoVerified }
        : {}),
      ...(input.status === 'BANNED'
        ? {
            banReason,
            bannedUntil: input.bannedUntil ? new Date(input.bannedUntil) : target.bannedUntil,
          }
        : {}),
      ...(input.status === 'ACTIVE' ? { banReason: null, bannedUntil: null } : {}),
    },
  });

  // 封禁后立刻踢掉所有会话，否则旧 refresh token 还能续 30 天
  if (input.status === 'BANNED') {
    await revokeAllForUser(userId);
  }

  await prisma.auditLog.create({
    data: {
      actorId,
      action: 'ADMIN_UPDATE_USER',
      targetType: 'USER',
      targetId: userId,
      metadata: {
        role: input.role ?? null,
        status: input.status ?? null,
        banReason: input.status === 'BANNED' ? banReason : null,
      },
    },
  });

  return toUserSelf(updated);
}

/* ------------------------------------------------------------ 数据看板 */

export async function getStats(days: number): Promise<AdminStats> {
  const since = windowStart(days);

  const campuses = await prisma.campus.findMany({ orderBy: { sortOrder: 'asc' } });

  const campusStats: CampusStats[] = await Promise.all(
    campuses.map(async (campus) => {
      const base: Prisma.CatWhereInput = {
        campusId: campus.id,
        deletedAt: null,
        reviewStatus: 'APPROVED',
      };

      const [totalCats, earTipCats, claimedNeuteredCats, newCats, newSightings] = await Promise.all([
        prisma.cat.count({ where: base }),
        prisma.cat.count({ where: { ...base, earTip: true } }),
        // 口径二：勾了「已绝育」或有耳标都算 —— 更接近实际但可能高估
        prisma.cat.count({ where: { ...base, OR: [{ neutered: true }, { earTip: true }] } }),
        prisma.cat.count({ where: { ...base, createdAt: { gte: since } } }),
        prisma.sighting.count({
          where: {
            deletedAt: null,
            reviewStatus: 'APPROVED',
            createdAt: { gte: since },
            cat: { campusId: campus.id, deletedAt: null },
          },
        }),
      ]);

      return {
        campusCode: campus.code as CampusCode,
        campusName: campus.name,
        totalCats,
        earTipCats,
        claimedNeuteredCats,
        newCats30d: newCats,
        newSightings30d: newSightings,
        neuterRateByEarTip: ratio(earTipCats, totalCats),
        neuterRateByClaim: ratio(claimedNeuteredCats, totalCats),
      };
    }),
  );

  const [cats, sightings, users, pendingCats, pendingSightings, earTipTotal, claimedTotal] =
    await Promise.all([
      prisma.cat.count({ where: { deletedAt: null, reviewStatus: 'APPROVED' } }),
      prisma.sighting.count({ where: { deletedAt: null, reviewStatus: 'APPROVED' } }),
      prisma.user.count({ where: { deletedAt: null } }),
      prisma.cat.count({ where: { deletedAt: null, reviewStatus: 'PENDING' } }),
      prisma.sighting.count({ where: { deletedAt: null, reviewStatus: 'PENDING' } }),
      prisma.cat.count({ where: { deletedAt: null, reviewStatus: 'APPROVED', earTip: true } }),
      prisma.cat.count({
        where: {
          deletedAt: null,
          reviewStatus: 'APPROVED',
          OR: [{ neutered: true }, { earTip: true }],
        },
      }),
    ]);

  return {
    generatedAt: new Date().toISOString(),
    windowDays: days,
    totals: {
      cats,
      sightings,
      users,
      earTipCats: earTipTotal,
      claimedNeuteredCats: claimedTotal,
      newCats: campusStats.reduce((sum, c) => sum + c.newCats30d, 0),
      newSightings: campusStats.reduce((sum, c) => sum + c.newSightings30d, 0),
      pendingCats,
      pendingSightings,
      neuterRateByEarTip: ratio(earTipTotal, cats),
      neuterRateByClaim: ratio(claimedTotal, cats),
    },
    campuses: campusStats,
  };
}

/** 校区列表兜底：库里还没 seed 时看板也不该 500 */
export function fallbackCampusStats(): CampusStats[] {
  return CAMPUS_META.map((meta) => ({
    campusCode: meta.code,
    campusName: meta.name,
    totalCats: 0,
    earTipCats: 0,
    claimedNeuteredCats: 0,
    newCats30d: 0,
    newSightings30d: 0,
    neuterRateByEarTip: 0,
    neuterRateByClaim: 0,
  }));
}
