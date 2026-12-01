import type {
  AdminReportItem,
  Paginated,
  ReportCreatedResult,
  ReportCreatePayload,
} from '@catmap/shared';
import { ApiError } from '../../lib/api-error';
import { prisma } from '../../lib/prisma';
import type { Viewer } from '../../serializers/cat';
import { toAdminReportItem, type ReportRow } from '../../serializers/interaction';
import { pushNotifications } from '../notifications/notifications.service';

/**
 * 举报。
 *
 * 设计上的两个取舍：
 *   1. 同一个人对同一个对象重复举报**不报错**，直接返回已有记录（`duplicate: true`）。
 *      报错会让用户以为没提交成功，反复点击；
 *   2. 举报结果对举报人是可见的（处理完发一条站内通知），否则没人愿意继续举报。
 */

function requireUserId(viewer: Viewer): string {
  if (!viewer.userId) throw ApiError.unauthorized('请先登录后再举报');
  return viewer.userId;
}

/** 确认被举报对象存在；不存在时同样报 NOT_FOUND，避免探测 */
async function assertTargetExists(payload: ReportCreatePayload, reporterId: string): Promise<void> {
  switch (payload.targetType) {
    case 'CAT': {
      const cat = await prisma.cat.findFirst({
        where: { id: payload.targetId, deletedAt: null },
        select: { id: true },
      });
      if (!cat) throw ApiError.notFound('要举报的猫档案不存在');
      return;
    }
    case 'SIGHTING': {
      const sighting = await prisma.sighting.findFirst({
        where: { id: payload.targetId, deletedAt: null },
        select: { id: true },
      });
      if (!sighting) throw ApiError.notFound('要举报的观测不存在');
      return;
    }
    case 'COMMENT': {
      const comment = await prisma.comment.findFirst({
        where: { id: payload.targetId, deletedAt: null },
        select: { id: true },
      });
      if (!comment) throw ApiError.notFound('要举报的评论不存在');
      return;
    }
    case 'USER': {
      if (payload.targetId === reporterId) {
        throw ApiError.badRequest('不能举报自己');
      }
      const user = await prisma.user.findFirst({
        where: { id: payload.targetId, deletedAt: null },
        select: { id: true },
      });
      if (!user) throw ApiError.notFound('要举报的用户不存在');
      return;
    }
  }
}

export async function createReport(
  viewer: Viewer,
  payload: ReportCreatePayload,
): Promise<ReportCreatedResult> {
  const reporterId = requireUserId(viewer);
  await assertTargetExists(payload, reporterId);

  const existing = await prisma.report.findUnique({
    where: {
      reporterId_targetType_targetId: {
        reporterId,
        targetType: payload.targetType,
        targetId: payload.targetId,
      },
    },
    select: { id: true, status: true },
  });
  if (existing) {
    return { id: existing.id, status: existing.status, duplicate: true };
  }

  const created = await prisma.report.create({
    data: {
      reporterId,
      targetType: payload.targetType,
      targetId: payload.targetId,
      reason: payload.reason,
      detail: payload.detail ?? null,
    },
    select: { id: true, status: true },
  });

  return { id: created.id, status: created.status, duplicate: false };
}

/* ---------------------------------------------------------------- 后台 */

const reportInclude = {
  reporter: {
    select: {
      id: true,
      displayName: true,
      avatarUrl: true,
      studentNoVerified: true,
      enrollYear: true,
      createdAt: true,
    },
  },
} as const;

/** 批量取被举报对象的标题，避免逐条查库 */
async function loadTargetMeta(
  reports: Array<{ targetType: ReportRow['targetType']; targetId: string }>,
): Promise<Map<string, { title: string | null; path: string | null }>> {
  const idsByType = (type: ReportRow['targetType']) =>
    [...new Set(reports.filter((r) => r.targetType === type).map((r) => r.targetId))];

  const catIds = idsByType('CAT');
  const sightingIds = idsByType('SIGHTING');
  const commentIds = idsByType('COMMENT');
  const userIds = idsByType('USER');

  const [cats, sightings, comments, users] = await Promise.all([
    catIds.length
      ? prisma.cat.findMany({ where: { id: { in: catIds } }, select: { id: true, name: true } })
      : Promise.resolve([]),
    sightingIds.length
      ? prisma.sighting.findMany({
          where: { id: { in: sightingIds } },
          select: { id: true, note: true, catId: true, cat: { select: { name: true } } },
        })
      : Promise.resolve([]),
    commentIds.length
      ? prisma.comment.findMany({
          where: { id: { in: commentIds } },
          select: { id: true, content: true, catId: true, sighting: { select: { catId: true } } },
        })
      : Promise.resolve([]),
    userIds.length
      ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, displayName: true } })
      : Promise.resolve([]),
  ]);

  const meta = new Map<string, { title: string | null; path: string | null }>();
  for (const cat of cats) {
    meta.set(`CAT:${cat.id}`, { title: cat.name ?? '未命名', path: `/cats/${cat.id}` });
  }
  for (const sighting of sightings) {
    meta.set(`SIGHTING:${sighting.id}`, {
      title: `${sighting.cat.name ?? '某只猫'}的观测${sighting.note ? `：${sighting.note.slice(0, 30)}` : ''}`,
      path: `/cats/${sighting.catId}`,
    });
  }
  for (const comment of comments) {
    const catId = comment.catId ?? comment.sighting?.catId ?? null;
    meta.set(`COMMENT:${comment.id}`, {
      title: `评论：${comment.content.slice(0, 40)}`,
      path: catId ? `/cats/${catId}` : null,
    });
  }
  for (const user of users) {
    meta.set(`USER:${user.id}`, { title: user.displayName, path: null });
  }
  return meta;
}

export async function listReports(query: {
  status?: 'PENDING' | 'RESOLVED' | 'DISMISSED';
  page: number;
  pageSize: number;
}): Promise<Paginated<AdminReportItem>> {
  const where = query.status ? { status: query.status } : {};

  const [total, rows] = await Promise.all([
    prisma.report.count({ where }),
    prisma.report.findMany({
      where,
      // 待处理的先来先看；已处理的看最近的
      orderBy: query.status === 'PENDING' || !query.status ? { createdAt: 'asc' } : { createdAt: 'desc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: reportInclude,
    }),
  ]);

  const meta = await loadTargetMeta(rows);

  return {
    items: rows.map((row) =>
      toAdminReportItem(row as unknown as ReportRow, meta.get(`${row.targetType}:${row.targetId}`) ?? {
        title: null,
        path: null,
      }),
    ),
    page: query.page,
    pageSize: query.pageSize,
    total,
    hasMore: query.page * query.pageSize < total,
  };
}

/** 处理举报：改状态、留备注、可选处置内容，最后通知举报人 */
export async function resolveReport(
  actorId: string,
  reportId: string,
  input: { status: 'RESOLVED' | 'DISMISSED'; note?: string; hideTarget?: boolean },
): Promise<AdminReportItem> {
  const report = await prisma.report.findUnique({
    where: { id: reportId },
    include: reportInclude,
  });
  if (!report) throw ApiError.notFound('举报记录不存在');

  const resolved = await prisma.$transaction(async (tx) => {
    if (input.hideTarget) {
      if (report.targetType === 'CAT') {
        await tx.cat.update({
          where: { id: report.targetId },
          data: { reviewStatus: 'HIDDEN', reviewNote: input.note ?? '因举报被下架' },
        });
      } else if (report.targetType === 'SIGHTING') {
        await tx.sighting.update({
          where: { id: report.targetId },
          data: { reviewStatus: 'HIDDEN', reviewNote: input.note ?? '因举报被下架' },
        });
      } else if (report.targetType === 'COMMENT') {
        await tx.comment.update({
          where: { id: report.targetId },
          data: { status: 'DELETED', deletedAt: new Date() },
        });
      }
      // USER 类型的举报不在这里封号：封禁要单独走 /admin/users/:id，避免误伤
    }

    const updated = await tx.report.update({
      where: { id: reportId },
      data: {
        status: input.status,
        resolutionNote: input.note ?? null,
        handledById: actorId,
        handledAt: new Date(),
      },
      include: reportInclude,
    });

    await pushNotifications(tx, [
      {
        userId: report.reporterId,
        type: 'SYSTEM',
        title: input.status === 'RESOLVED' ? '你提交的举报已处理' : '你提交的举报已驳回',
        body:
          input.note ??
          (input.status === 'RESOLVED' ? '感谢你帮忙维护档案质量' : '我们会继续观察，感谢反馈'),
        linkPath: null,
      },
    ]);

    await tx.auditLog.create({
      data: {
        actorId,
        action: `ADMIN_RESOLVE_REPORT_${input.status}`,
        targetType: 'REPORT',
        targetId: reportId,
        metadata: {
          targetType: report.targetType,
          targetId: report.targetId,
          hideTarget: Boolean(input.hideTarget),
          note: input.note ?? null,
        },
      },
    });

    return updated;
  });

  const meta = await loadTargetMeta([resolved]);
  return toAdminReportItem(
    resolved as unknown as ReportRow,
    meta.get(`${resolved.targetType}:${resolved.targetId}`) ?? { title: null, path: null },
  );
}
