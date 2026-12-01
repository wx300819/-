import type { CheckinResult, ToggleResult } from '@catmap/shared';
import { env } from '../../env';
import { ApiError } from '../../lib/api-error';
import { prisma } from '../../lib/prisma';
import { shanghaiToday } from '../../lib/time';
import type { Viewer } from '../../serializers/cat';
import { refreshCatAggregates } from '../cats/cats.write.service';

/**
 * 点赞 / 关注 / 打卡。
 *
 * 三个动作都要求登录，但它们的语义不一样：
 *   - 点赞、关注是"开关"，重复调用就是取消；
 *   - 打卡是"每日一次"的幂等操作，重复调用不报错、也不重复计数。
 *
 * 计数冗余在 `cats.likeCount` / `cats.followCount`，必须在同一个事务里
 * 跟着增删一起改，否则列表页和详情页会显示不一致的数字。
 */

function requireUserId(viewer: Viewer): string {
  if (!viewer.userId) throw ApiError.unauthorized('请先登录');
  return viewer.userId;
}

/** 只允许对「已公开、未删除」的猫做互动 */
async function loadPublicCat(catId: string) {
  const cat = await prisma.cat.findFirst({
    where: { id: catId, deletedAt: null, reviewStatus: 'APPROVED' },
    select: {
      id: true,
      name: true,
      likeCount: true,
      followCount: true,
      lastSeenAt: true,
      sightingCount: true,
    },
  });
  if (!cat) throw ApiError.notFound('这只猫的档案不存在或还没公开');
  return cat;
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002';
}

/* ---------------------------------------------------------------- 点赞 */

export async function toggleLike(viewer: Viewer, catId: string): Promise<ToggleResult> {
  const userId = requireUserId(viewer);
  const cat = await loadPublicCat(catId);

  const existing = await prisma.catLike.findUnique({
    where: { catId_userId: { catId, userId } },
    select: { id: true },
  });

  if (existing) {
    const [, updated] = await prisma.$transaction([
      prisma.catLike.delete({ where: { id: existing.id } }),
      prisma.cat.update({
        where: { id: catId },
        // 兜底减到 0 就不再减：历史数据里可能有存量计数偏小，不能出现负数
        data: { likeCount: { decrement: cat.likeCount > 0 ? 1 : 0 } },
        select: { likeCount: true },
      }),
    ]);
    return { active: false, count: updated.likeCount };
  }

  try {
    const [, updated] = await prisma.$transaction([
      prisma.catLike.create({ data: { catId, userId } }),
      prisma.cat.update({
        where: { id: catId },
        data: { likeCount: { increment: 1 } },
        select: { likeCount: true },
      }),
    ]);
    return { active: true, count: updated.likeCount };
  } catch (error) {
    // 双击或并发重复提交：唯一索引挡住了第二次，按"已点赞"返回即可
    if (isUniqueViolation(error)) {
      const fresh = await prisma.cat.findUnique({ where: { id: catId }, select: { likeCount: true } });
      return { active: true, count: fresh?.likeCount ?? cat.likeCount };
    }
    throw error;
  }
}

/* ---------------------------------------------------------------- 关注 */

export async function toggleFollow(viewer: Viewer, catId: string): Promise<ToggleResult> {
  const userId = requireUserId(viewer);
  const cat = await loadPublicCat(catId);

  const existing = await prisma.catFollow.findUnique({
    where: { catId_userId: { catId, userId } },
    select: { id: true },
  });

  if (existing) {
    const [, updated] = await prisma.$transaction([
      prisma.catFollow.delete({ where: { id: existing.id } }),
      prisma.cat.update({
        where: { id: catId },
        data: { followCount: { decrement: cat.followCount > 0 ? 1 : 0 } },
        select: { followCount: true },
      }),
    ]);
    return { active: false, count: updated.followCount };
  }

  try {
    const [, updated] = await prisma.$transaction([
      prisma.catFollow.create({ data: { catId, userId } }),
      prisma.cat.update({
        where: { id: catId },
        data: { followCount: { increment: 1 } },
        select: { followCount: true },
      }),
    ]);
    return { active: true, count: updated.followCount };
  } catch (error) {
    if (isUniqueViolation(error)) {
      const fresh = await prisma.cat.findUnique({ where: { id: catId }, select: { followCount: true } });
      return { active: true, count: fresh?.followCount ?? cat.followCount };
    }
    throw error;
  }
}

/* ---------------------------------------------------------------- 打卡 */

/**
 * 「我今天也见到它了」。
 *
 * 规则（见设计文档 D8）：
 *   - 每只猫、每个人、每天最多一条；
 *   - 不计坐标、不带照片，所以不会在地图上产生新点位；
 *   - 默认自动过审（打卡几乎没有内容风险，走人工审核会让人不想点）；
 *   - 审核通过时刷新 `lastSeenAt`，让这只猫在"最近出现"排序里往前挪。
 *
 * 并发下靠 `sightings_checkin_daily_key` 这个部分唯一索引兜底：
 * 两次请求同时进来，第二次会撞唯一键，这里翻译成"今天已经打过卡"。
 */
export async function checkinToday(viewer: Viewer, catId: string): Promise<CheckinResult> {
  const userId = requireUserId(viewer);
  const cat = await loadPublicCat(catId);
  const day = shanghaiToday();

  const existing = await prisma.sighting.findFirst({
    where: { catId, userId, kind: 'CHECKIN', checkinDate: day, deletedAt: null },
    select: { id: true },
  });
  if (existing) {
    return {
      sightingId: existing.id,
      catId,
      lastSeenAt: cat.lastSeenAt.toISOString(),
      sightingCount: cat.sightingCount,
      alreadyCheckedIn: true,
    };
  }

  const reviewStatus = env.autoApprove.checkin ? 'APPROVED' : 'PENDING';

  try {
    const created = await prisma.$transaction(async (tx) => {
      const sighting = await tx.sighting.create({
        data: {
          catId,
          userId,
          kind: 'CHECKIN',
          // 打卡的"时间"就是现在；checkinDate 只用于每日一次的去重
          sightedAt: new Date(),
          checkinDate: day,
          reviewStatus,
        },
        select: { id: true },
      });
      if (reviewStatus === 'APPROVED') {
        await refreshCatAggregates(tx, catId, cat.lastSeenAt);
      }
      return sighting;
    });

    const fresh = await prisma.cat.findUnique({
      where: { id: catId },
      select: { lastSeenAt: true, sightingCount: true },
    });

    return {
      sightingId: created.id,
      catId,
      lastSeenAt: (fresh?.lastSeenAt ?? cat.lastSeenAt).toISOString(),
      sightingCount: fresh?.sightingCount ?? cat.sightingCount + 1,
      alreadyCheckedIn: false,
    };
  } catch (error) {
    if (isUniqueViolation(error)) {
      const again = await prisma.sighting.findFirst({
        where: { catId, userId, kind: 'CHECKIN', checkinDate: day },
        select: { id: true },
      });
      return {
        sightingId: again?.id ?? '',
        catId,
        lastSeenAt: cat.lastSeenAt.toISOString(),
        sightingCount: cat.sightingCount,
        alreadyCheckedIn: true,
      };
    }
    throw error;
  }
}
