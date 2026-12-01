import type { FollowedCatItem, MyCatList, Paginated } from '@catmap/shared';
import { LIMITS } from '@catmap/shared';
import { prisma } from '../../lib/prisma';
import {
  toFollowedCatItem,
  toMyCatItem,
  type MyCatRow,
} from '../../serializers/interaction';

/**
 * 「我的」页面用到的两个列表。
 *
 * 和地图、详情页的关键区别：这里**包含未过审内容**，因为作者需要看到
 * 「我提交的东西现在是什么状态」；而 `reviewNote` 就是驳回理由，
 * 不给出去的话作者只能看到一个「已驳回」的标签，改都无从改起。
 */

const myCatInclude = {
  campus: { select: { code: true, name: true } },
  sightings: {
    where: { deletedAt: null, reviewStatus: 'APPROVED' as const },
    orderBy: { sightedAt: 'desc' as const },
    take: 1,
    select: {
      media: {
        orderBy: { sortOrder: 'asc' as const },
        take: 1,
        select: { media: { select: { url: true, thumbUrl: true } } },
      },
    },
  },
} as const;

/** 我上传的猫档案：含 PENDING / REJECTED / HIDDEN */
export async function listMyCats(
  userId: string,
  page: number,
  pageSize: number = LIMITS.pageSizeDefault,
): Promise<MyCatList> {
  const where = { createdById: userId, deletedAt: null };

  const [total, rows] = await Promise.all([
    prisma.cat.count({ where }),
    prisma.cat.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: myCatInclude,
    }),
  ]);

  return {
    items: rows.map((row) => toMyCatItem(row as unknown as MyCatRow)),
    page,
    pageSize,
    total,
    hasMore: page * pageSize < total,
  };
}

/**
 * 我关注的猫。
 *
 * 排序按「关注时间倒序」而不是猫的更新时间：用户来这里通常是
 * 「看看我关注的那几只」，而不是「看最近谁有动静」；有动静的用 `hasUpdate` 标出来。
 */
export async function listMyFollows(
  userId: string,
  page: number,
  pageSize: number = LIMITS.pageSizeDefault,
): Promise<Paginated<FollowedCatItem>> {
  const where = { userId, cat: { deletedAt: null } };

  const [total, rows] = await Promise.all([
    prisma.catFollow.count({ where }),
    prisma.catFollow.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { cat: { include: myCatInclude } },
    }),
  ]);

  return {
    items: rows.map((row) => toFollowedCatItem(row.cat as unknown as MyCatRow, row.createdAt)),
    page,
    pageSize,
    total,
    hasMore: page * pageSize < total,
  };
}
