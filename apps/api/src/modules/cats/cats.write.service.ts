import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type {
  CatCreatedResult,
  CreateCatPayload,
  CreateSightingPayload,
  ReviewStatus,
  SightingCreatedResult,
  UpdateCatPayload,
} from '@catmap/shared';
import { deriveMapStatus } from '@catmap/shared';
import { prisma } from '../../lib/prisma';
import { ApiError } from '../../lib/api-error';
import { computeFuzzyPoint } from '../../lib/fuzzy';
import { assertMediaOwnedBy } from '../media/media.service';
import { notifyFollowers } from '../notifications/notifications.service';
import { env } from '../../env';
import type { Viewer } from '../../serializers/cat';

/**
 * 写操作的业务层。
 *
 * 三条规则贯穿全文件：
 * 1. 谁能改：只有作者与管理员能改档案；任何登录用户都能给「已公开的猫」追加观测
 *    （需求明确要求多人共同维护，否则一只猫只有最初的建档人能更新，档案很快过期）。
 * 2. 改完再审：已过审内容被编辑后回到 PENDING（除非开了自动过审），
 *    否则任何人都能先传合规内容过审、再改成违规内容。
 * 3. 坐标与状态永远从结构化字段派生：不让前端直接传 status，避免出现
 *    「健康但状态=已故」这种自相矛盾的数据。
 */

function requireUserId(viewer: Viewer): string {
  if (!viewer.userId) throw ApiError.unauthorized('请先登录');
  return viewer.userId;
}

/** 照片与观测/档案的关联：顺序即展示顺序，第一张当封面 */
function mediaLinkCreate(mediaIds: string[] | undefined) {
  return (mediaIds ?? []).map((mediaId, index) => ({
    mediaId,
    sortOrder: index,
  }));
}

/** 只有作者与管理员能编辑既有档案 */
function assertCanManage(ownerId: string, viewer: Viewer): void {
  if (!viewer.userId) throw ApiError.unauthorized('请先登录');
  if (viewer.role === 'ADMIN') return;
  if (viewer.userId !== ownerId) {
    throw ApiError.forbidden('只有建档人（或管理员）能修改这只猫的档案');
  }
}

/**
 * 新建档案 + 首次观测（一个事务）。
 *
 * 为什么一次提交两件事：没有观测的档案是鬼数据 —— 档案页时间线为空、
 * 地图上却有个点。合在一个事务里，要么都成功，要么都不落库。
 */
export async function createCat(viewer: Viewer, payload: CreateCatPayload): Promise<CatCreatedResult> {
  const userId = requireUserId(viewer);

  const campus = await prisma.campus.findUnique({
    where: { code: payload.campusCode },
    select: { id: true },
  });
  if (!campus) throw ApiError.badRequest('校区不存在，请刷新页面后重试');

  const mediaIds = payload.mediaIds ?? [];
  await assertMediaOwnedBy(userId, mediaIds);

  const catId = randomUUID();
  const fuzzy = computeFuzzyPoint(payload.lat, payload.lng, catId);
  const status = deriveMapStatus(payload);
  // 首次观测与建档是同一个审核单元：猫过审，时间线里的第一条才一起出现在地图上
  const reviewStatus: ReviewStatus = env.autoApprove.cat ? 'APPROVED' : 'PENDING';

  const created = await prisma.$transaction(async (tx) => {
    const cat = await tx.cat.create({
      data: {
        id: catId,
        campusId: campus.id,
        createdById: userId,
        name: payload.name ?? null,
        description: payload.description ?? null,
        sex: payload.sex,
        coatColor: payload.coatColor,
        health: payload.health,
        temperament: payload.temperament,
        neutered: payload.neutered,
        earTip: payload.earTip,
        isMissing: payload.isMissing,
        isDeceased: payload.isDeceased,
        activeTime: payload.activeTime ?? null,
        locationPrivacy: payload.locationPrivacy,
        lat: payload.lat.toFixed(6),
        lng: payload.lng.toFixed(6),
        // 模糊点在写入时算一次就固定下来，之后每次读都是同一个点
        fuzzyLat: fuzzy.lat.toFixed(6),
        fuzzyLng: fuzzy.lng.toFixed(6),
        status,
        reviewStatus,
        lastSeenAt: payload.sightedAt,
        sightingCount: 1,
        // 首条观测与档案同时创建，地图点与时间线才不会脱节
        sightings: env.autoApprove.cat
          ? {
              create: {
                userId,
                kind: 'OBSERVATION',
                note: payload.note ?? null,
                sightedAt: payload.sightedAt,
                lat: payload.lat.toFixed(6),
                lng: payload.lng.toFixed(6),
                observedHealth: payload.observedHealth ?? payload.health,
                observedNeutered: payload.observedNeutered ?? payload.neutered,
                observedEarTip: payload.observedEarTip ?? payload.earTip,
                reviewStatus,
                media: { create: mediaLinkCreate(mediaIds) },
              },
            }
          : {
              create: {
                userId,
                kind: 'OBSERVATION',
                note: payload.note ?? null,
                sightedAt: payload.sightedAt,
                lat: payload.lat.toFixed(6),
                lng: payload.lng.toFixed(6),
                observedHealth: payload.observedHealth ?? payload.health,
                observedNeutered: payload.observedNeutered ?? payload.neutered,
                observedEarTip: payload.observedEarTip ?? payload.earTip,
                reviewStatus: 'PENDING',
                media: { create: mediaLinkCreate(mediaIds) },
              },
            },
      },
      select: { id: true, reviewStatus: true, sightings: { select: { id: true }, take: 1 } },
    });
    return cat;
  });

  return {
    catId: created.id,
    sightingId: created.sightings[0]?.id ?? '',
    reviewStatus: created.reviewStatus,
    visibleOnMap: created.reviewStatus === 'APPROVED',
  };
}

/**
 * 给已有猫追加一次观测。
 *
 * 任何人登录后都能追加（多人维护），但只能编辑/删除自己那条。
 * 只有「已过审且比档案更晚」的观测才会刷新地图点与状态 ——
 * 补录三个月前的一次目击，不应该把这只猫的状态改回三个月前。
 */
export async function addSighting(
  viewer: Viewer,
  catId: string,
  payload: CreateSightingPayload,
): Promise<SightingCreatedResult> {
  const userId = requireUserId(viewer);

  const cat = await prisma.cat.findFirst({
    where: { id: catId, deletedAt: null },
    select: {
      id: true,
      reviewStatus: true,
      createdById: true,
      name: true,
      health: true,
      neutered: true,
      earTip: true,
      isMissing: true,
      isDeceased: true,
      lastSeenAt: true,
    },
  });
  if (!cat) throw ApiError.notFound('这只猫的档案不存在或已被删除');
  if (cat.reviewStatus !== 'APPROVED') {
    throw ApiError.forbidden('这只猫的档案还在审核中，暂时不能追加观测');
  }

  const mediaIds = payload.mediaIds ?? [];
  await assertMediaOwnedBy(userId, mediaIds);

  const reviewStatus: ReviewStatus = env.autoApprove.sighting ? 'APPROVED' : 'PENDING';

  const { sighting, status, lastSeenAt, sightingCount } = await prisma.$transaction(async (tx) => {
    const row = await tx.sighting.create({
      data: {
        catId,
        userId,
        kind: 'OBSERVATION',
        note: payload.note ?? null,
        sightedAt: payload.sightedAt,
        lat: payload.lat.toFixed(6),
        lng: payload.lng.toFixed(6),
        observedHealth: payload.observedHealth ?? null,
        observedNeutered: payload.observedNeutered ?? null,
        observedEarTip: payload.observedEarTip ?? null,
        reviewStatus,
        media: { create: mediaLinkCreate(mediaIds) },
      },
      select: { id: true },
    });

    if (reviewStatus !== 'APPROVED') {
      return { sighting: row, status: deriveMapStatus(cat), lastSeenAt: cat.lastSeenAt, sightingCount: 0 };
    }

    // 只在「这条观测比档案更晚」时更新状态，补录旧观测不改变现状
    const isNewest = payload.sightedAt.getTime() >= cat.lastSeenAt.getTime();
    const merged = {
      health: payload.observedHealth ?? cat.health,
      neutered: payload.observedNeutered ?? cat.neutered,
      earTip: payload.observedEarTip ?? cat.earTip,
    };
    const nextStatus = deriveMapStatus({
      ...merged,
      isMissing: cat.isMissing,
      isDeceased: cat.isDeceased,
    });

    const aggregates = await refreshCatAggregates(tx, catId, cat.lastSeenAt);
    if (isNewest) {
      await tx.cat.update({
        where: { id: catId },
        data: {
          ...merged,
          status: nextStatus,
          lastSeenAt: payload.sightedAt,
        },
      });
    } else {
      await tx.cat.update({ where: { id: catId }, data: { status: nextStatus } });
    }

    // 关注的猫有新观测：只在审核通过后通知，避免给关注者推一堆待审内容
    await notifyFollowers(tx, { id: catId, name: cat.name }, userId);

    return {
      sighting: row,
      status: isNewest ? nextStatus : deriveMapStatus(merged),
      lastSeenAt: isNewest ? payload.sightedAt : aggregates.lastSeenAt,
      sightingCount: aggregates.count,
    };
  });

  return {
    catId,
    sightingId: sighting.id,
    reviewStatus,
    status,
    lastSeenAt: lastSeenAt.toISOString(),
    sightingCount,
    visibleOnMap: reviewStatus === 'APPROVED',
  };
}

/** 重算档案上的冗余聚合（lastSeenAt / sightingCount），只统计已过审未删除的观测 */
export async function refreshCatAggregates(
  tx: Prisma.TransactionClient,
  catId: string,
  fallbackLastSeenAt: Date,
): Promise<{ lastSeenAt: Date; count: number }> {
  const where: Prisma.SightingWhereInput = {
    catId,
    deletedAt: null,
    reviewStatus: 'APPROVED',
  };
  const [latest, count] = await Promise.all([
    tx.sighting.findFirst({ where, orderBy: { sightedAt: 'desc' }, select: { sightedAt: true } }),
    tx.sighting.count({ where }),
  ]);

  const lastSeenAt = latest?.sightedAt ?? fallbackLastSeenAt;
  await tx.cat.update({ where: { id: catId }, data: { lastSeenAt, sightingCount: count } });
  return { lastSeenAt, count };
}

/**
 * 编辑档案。
 *
 * 编辑后回到待审核（除非自动过审）：否则可以「先传合规内容过审，再改成违规内容」。
 */
export async function updateCat(
  viewer: Viewer,
  catId: string,
  payload: UpdateCatPayload,
): Promise<{ reviewStatus: ReviewStatus; status: string }> {
  requireUserId(viewer);

  const cat = await prisma.cat.findFirst({
    where: { id: catId, deletedAt: null },
    select: {
      id: true,
      createdById: true,
      reviewStatus: true,
      health: true,
      neutered: true,
      earTip: true,
      isMissing: true,
      isDeceased: true,
      locationPrivacy: true,
    },
  });
  if (!cat) throw ApiError.notFound('这只猫的档案不存在或已被删除');
  assertCanManage(cat.createdById, viewer);
  if (cat.reviewStatus === 'HIDDEN') {
    throw ApiError.forbidden('该档案已被管理员下架，请联系管理员处理');
  }

  const data: Prisma.CatUpdateInput = {};
  if (payload.name !== undefined) data.name = payload.name;
  if (payload.description !== undefined) data.description = payload.description;
  if (payload.sex !== undefined) data.sex = payload.sex;
  if (payload.coatColor !== undefined) data.coatColor = payload.coatColor;
  if (payload.health !== undefined) data.health = payload.health;
  if (payload.temperament !== undefined) data.temperament = payload.temperament;
  if (payload.neutered !== undefined) data.neutered = payload.neutered;
  if (payload.earTip !== undefined) data.earTip = payload.earTip;
  if (payload.isMissing !== undefined) data.isMissing = payload.isMissing;
  if (payload.isDeceased !== undefined) data.isDeceased = payload.isDeceased;
  if (payload.activeTime !== undefined) data.activeTime = payload.activeTime;
  if (payload.locationPrivacy !== undefined) data.locationPrivacy = payload.locationPrivacy;
  if (payload.campusCode !== undefined) {
    const campus = await prisma.campus.findUnique({
      where: { code: payload.campusCode },
      select: { id: true },
    });
    if (!campus) throw ApiError.badRequest('校区不存在，请刷新页面后重试');
    data.campus = { connect: { id: campus.id } };
  }

  // 坐标改了要重算模糊点，否则精确点动了、模糊点还停在老位置
  if (payload.lat !== undefined && payload.lng !== undefined) {
    const fuzzy = computeFuzzyPoint(payload.lat, payload.lng, cat.id);
    data.lat = payload.lat.toFixed(6);
    data.lng = payload.lng.toFixed(6);
    data.fuzzyLat = fuzzy.lat.toFixed(6);
    data.fuzzyLng = fuzzy.lng.toFixed(6);
  }

  const merged = {
    health: payload.health ?? cat.health,
    neutered: payload.neutered ?? cat.neutered,
    earTip: payload.earTip ?? cat.earTip,
    isMissing: payload.isMissing ?? cat.isMissing,
    isDeceased: payload.isDeceased ?? cat.isDeceased,
  };
  data.status = deriveMapStatus(merged);

  const reviewStatus: ReviewStatus = env.autoApprove.cat ? 'APPROVED' : 'PENDING';
  data.reviewStatus = reviewStatus;

  await prisma.cat.update({ where: { id: catId }, data });

  return { reviewStatus, status: data.status };
}

/** 删除档案：软删除，时间线保留（误删可恢复，也便于管理员追溯） */
export async function deleteCat(viewer: Viewer, catId: string): Promise<void> {
  requireUserId(viewer);
  const cat = await prisma.cat.findFirst({
    where: { id: catId, deletedAt: null },
    select: { id: true, createdById: true },
  });
  if (!cat) throw ApiError.notFound('这只猫的档案不存在或已被删除');
  assertCanManage(cat.createdById, viewer);

  await prisma.cat.update({ where: { id: catId }, data: { deletedAt: new Date() } });
}

/** 编辑观测：只有作者本人与管理员能改；改完回到待审核 */
export async function updateSighting(
  viewer: Viewer,
  sightingId: string,
  payload: {
    sightedAt?: Date;
    note?: string;
    lat?: number;
    lng?: number;
    observedHealth?: string;
    observedNeutered?: boolean;
    observedEarTip?: boolean;
    mediaIds?: string[];
  },
): Promise<{ reviewStatus: ReviewStatus }> {
  const userId = requireUserId(viewer);

  const sighting = await prisma.sighting.findFirst({
    where: { id: sightingId, deletedAt: null },
    select: { id: true, userId: true, catId: true, reviewStatus: true },
  });
  if (!sighting) throw ApiError.notFound('这条观测不存在或已被删除');
  if (viewer.role !== 'ADMIN' && sighting.userId !== userId) {
    throw ApiError.forbidden('只能修改自己提交的观测');
  }
  if (sighting.reviewStatus === 'HIDDEN') {
    throw ApiError.forbidden('这条观测已被管理员下架，请联系管理员处理');
  }

  if (payload.mediaIds) {
    await assertMediaOwnedBy(userId, payload.mediaIds);
  }

  const reviewStatus: ReviewStatus = env.autoApprove.sighting ? 'APPROVED' : 'PENDING';

  await prisma.$transaction(async (tx) => {
    await tx.sighting.update({
      where: { id: sightingId },
      data: {
        ...(payload.sightedAt ? { sightedAt: payload.sightedAt } : {}),
        ...(payload.note !== undefined ? { note: payload.note } : {}),
        ...(payload.lat !== undefined && payload.lng !== undefined
          ? { lat: payload.lat.toFixed(6), lng: payload.lng.toFixed(6) }
          : {}),
        ...(payload.observedHealth !== undefined
          ? { observedHealth: payload.observedHealth as never }
          : {}),
        ...(payload.observedNeutered !== undefined
          ? { observedNeutered: payload.observedNeutered }
          : {}),
        ...(payload.observedEarTip !== undefined ? { observedEarTip: payload.observedEarTip } : {}),
        reviewStatus,
      },
    });

    if (payload.mediaIds) {
      // 全量替换：先删旧关联再按新顺序建，避免顺序错乱
      await tx.sightingMedia.deleteMany({ where: { sightingId } });
      if (payload.mediaIds.length > 0) {
        await tx.sightingMedia.createMany({
          data: payload.mediaIds.map((mediaId, index) => ({ sightingId, mediaId, sortOrder: index })),
        });
      }
    }

    const cat = await tx.cat.findUnique({ where: { id: sighting.catId }, select: { lastSeenAt: true } });
    await refreshCatAggregates(tx, sighting.catId, cat?.lastSeenAt ?? new Date());
  });

  return { reviewStatus };
}

/** 删除观测：软删除，并把档案上的冗余计数与最近观测时间重算 */
export async function deleteSighting(viewer: Viewer, sightingId: string): Promise<void> {
  const userId = requireUserId(viewer);
  const sighting = await prisma.sighting.findFirst({
    where: { id: sightingId, deletedAt: null },
    select: { id: true, userId: true, catId: true },
  });
  if (!sighting) throw ApiError.notFound('这条观测不存在或已被删除');
  if (viewer.role !== 'ADMIN' && sighting.userId !== userId) {
    throw ApiError.forbidden('只能删除自己提交的观测');
  }

  await prisma.$transaction(async (tx) => {
    await tx.sighting.update({ where: { id: sightingId }, data: { deletedAt: new Date() } });
    const cat = await tx.cat.findUnique({ where: { id: sighting.catId }, select: { lastSeenAt: true } });
    await refreshCatAggregates(tx, sighting.catId, cat?.lastSeenAt ?? new Date());
  });
}
