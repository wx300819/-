import type { Prisma } from '@prisma/client';
import type { CommentCreatePayload, CommentList } from '@catmap/shared';
import { LIMITS } from '@catmap/shared';
import { ApiError } from '../../lib/api-error';
import { prisma } from '../../lib/prisma';
import type { Viewer } from '../../serializers/cat';
import { toCommentDto } from '../../serializers/interaction';
import { pushNotifications } from '../notifications/notifications.service';

/**
 * 评论。
 *
 * 产品口径（R6 默认值，用户未另行指定）：
 *   - **先发后审**：评论提交后立刻可见，管理员可以下架、任何人都可以举报；
 *   - 评论只能挂在「已公开的猫」或「已公开的观测」上；
 *   - 回复只做一层（顶层评论 ↔ 回复），不做无限嵌套 —— 移动端上三层以上读起来就乱了。
 *
 * 计数 `commentCount` 冗余在猫/观测上，删除评论时必须同步减，否则详情页数字会一直涨。
 */

const commentInclude = {
  author: {
    select: {
      id: true,
      displayName: true,
      avatarUrl: true,
      studentNoVerified: true,
      enrollYear: true,
      createdAt: true,
    },
  },
  parent: { select: { author: { select: { displayName: true } } } },
} as const;

type TargetFilter = { catId: string } | { sightingId: string };

interface ResolvedTarget {
  filter: TargetFilter;
  /** 通知/计数要用的归属信息 */
  catId: string;
  catName: string | null;
  catOwnerId: string;
}

function requireUserId(viewer: Viewer): string {
  if (!viewer.userId) throw ApiError.unauthorized('请先登录');
  return viewer.userId;
}

/** 猫档案：已公开，或本人/管理员可见的未公开内容 */
async function resolveCatTarget(catId: string, viewer: Viewer): Promise<ResolvedTarget> {
  const cat = await prisma.cat.findFirst({
    where: { id: catId, deletedAt: null },
    select: { id: true, name: true, reviewStatus: true, createdById: true },
  });
  if (!cat) throw ApiError.notFound('这只猫的档案不存在或已被删除');

  const visible =
    cat.reviewStatus === 'APPROVED' ||
    (cat.reviewStatus !== 'HIDDEN' &&
      viewer.userId !== null &&
      (viewer.userId === cat.createdById || viewer.role === 'ADMIN'));
  if (!visible) throw ApiError.notFound('这只猫的档案不存在或还在审核中');

  return {
    filter: { catId: cat.id },
    catId: cat.id,
    catName: cat.name,
    catOwnerId: cat.createdById,
  };
}

/** 观测：必须已过审（作者与管理员能看自己的待审观测） */
async function resolveSightingTarget(
  sightingId: string,
  viewer: Viewer,
): Promise<ResolvedTarget> {
  const sighting = await prisma.sighting.findFirst({
    where: { id: sightingId, deletedAt: null },
    select: {
      id: true,
      userId: true,
      catId: true,
      kind: true,
      reviewStatus: true,
      cat: { select: { name: true, createdById: true, reviewStatus: true } },
    },
  });
  if (!sighting) throw ApiError.notFound('这条观测不存在或已被删除');
  if (sighting.cat.reviewStatus === 'HIDDEN' && viewer.role !== 'ADMIN') {
    throw ApiError.notFound('这条观测不存在或已被删除');
  }

  const visible =
    sighting.reviewStatus === 'APPROVED' ||
    (sighting.reviewStatus !== 'HIDDEN' &&
      viewer.userId !== null &&
      (viewer.userId === sighting.userId || viewer.role === 'ADMIN'));
  if (!visible) throw ApiError.notFound('这条观测不存在或还在审核中');

  return {
    filter: { sightingId: sighting.id },
    catId: sighting.catId,
    catName: sighting.cat.name,
    catOwnerId: sighting.cat.createdById,
  };
}

export async function resolveTarget(
  kind: 'cat' | 'sighting',
  id: string,
  viewer: Viewer,
): Promise<ResolvedTarget> {
  return kind === 'cat' ? resolveCatTarget(id, viewer) : resolveSightingTarget(id, viewer);
}

/** 评论列表：顶层评论分页，其下回复一次性带出（回复量受单页顶层数限制） */
export async function listComments(
  target: ResolvedTarget,
  viewer: Viewer,
  page = 1,
  pageSize: number = LIMITS.pageSizeDefault,
): Promise<CommentList> {
  const topWhere = { ...target.filter, parentId: null, deletedAt: null, status: 'ACTIVE' as const };

  const [total, topRows] = await Promise.all([
    prisma.comment.count({ where: topWhere }),
    prisma.comment.findMany({
      where: topWhere,
      orderBy: { createdAt: 'asc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: commentInclude,
    }),
  ]);

  const replyRows =
    topRows.length > 0
      ? await prisma.comment.findMany({
          where: {
            parentId: { in: topRows.map((row) => row.id) },
            deletedAt: null,
            status: 'ACTIVE',
          },
          orderBy: { createdAt: 'asc' },
          include: commentInclude,
        })
      : [];

  // 顶层与回复按时间穿插排列，读起来才像一段对话
  const items = [...topRows, ...replyRows]
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((row) => toCommentDto(row, viewer));

  return {
    items,
    page,
    pageSize,
    total,
    hasMore: page * pageSize < total,
  };
}

async function incrementCommentCount(
  tx: Prisma.TransactionClient,
  target: ResolvedTarget,
  delta: number,
): Promise<void> {
  if ('catId' in target.filter) {
    await tx.cat.update({
      where: { id: target.filter.catId },
      data: { commentCount: { increment: delta } },
    });
    return;
  }
  await tx.sighting.update({
    where: { id: target.filter.sightingId },
    data: { commentCount: { increment: delta } },
  });
}

/** 发表评论 / 回复 */
export async function createComment(
  kind: 'cat' | 'sighting',
  id: string,
  viewer: Viewer,
  payload: CommentCreatePayload,
) {
  const userId = requireUserId(viewer);
  const target = await resolveTarget(kind, id, viewer);

  let parent: { id: string; authorId: string; parentId: string | null } | null = null;
  if (payload.parentId) {
    parent = await prisma.comment.findFirst({
      where: { id: payload.parentId, deletedAt: null, status: 'ACTIVE', ...target.filter },
      select: { id: true, authorId: true, parentId: true },
    });
    if (!parent) throw ApiError.badRequest('要回复的评论不存在或已被删除');
    if (parent.parentId) throw ApiError.badRequest('回复只支持一层，请直接回复顶层评论');
  }

  const created = await prisma.$transaction(async (tx) => {
    const comment = await tx.comment.create({
      data: {
        authorId: userId,
        content: payload.content,
        parentId: parent?.id ?? null,
        ...('catId' in target.filter
          ? { catId: target.filter.catId }
          : { sightingId: target.filter.sightingId }),
      },
      include: commentInclude,
    });

    await incrementCommentCount(tx, target, 1);

    // 只有「回复别人」才通知：给自己的档案留言不需要打扰自己
    if (parent && parent.authorId !== userId) {
      await pushNotifications(tx, [
        {
          userId: parent.authorId,
          type: 'COMMENT_REPLIED',
          title: `${viewer.userId === userId ? '有人' : '有人'}回复了你的评论`,
          body: payload.content.slice(0, 60),
          linkPath: `/cats/${target.catId}`,
        },
      ]);
    }

    return comment;
  });

  return toCommentDto(created, viewer);
}

/** 删除评论：作者本人或管理员；删顶层时连它的回复一起软删 */
export async function deleteComment(viewer: Viewer, commentId: string) {
  const userId = requireUserId(viewer);

  const comment = await prisma.comment.findFirst({
    where: { id: commentId, deletedAt: null },
    select: { id: true, authorId: true, catId: true, sightingId: true },
  });
  if (!comment) throw ApiError.notFound('评论不存在或已被删除');

  if (comment.authorId !== userId && viewer.role !== 'ADMIN') {
    throw ApiError.forbidden('只能删除自己的评论');
  }

  const target: ResolvedTarget = {
    filter: comment.catId ? { catId: comment.catId } : { sightingId: comment.sightingId! },
    catId: comment.catId ?? '',
    catName: null,
    catOwnerId: '',
  };

  const removed = await prisma.$transaction(async (tx) => {
    const children = await tx.comment.findMany({
      where: { parentId: comment.id, deletedAt: null },
      select: { id: true },
    });
    const ids = [comment.id, ...children.map((child) => child.id)];
    await tx.comment.updateMany({
      where: { id: { in: ids } },
      data: { deletedAt: new Date(), status: 'DELETED' },
    });
    await incrementCommentCount(tx, target, -ids.length);
    return ids.length;
  });

  return { deleted: removed };
}
