import type { AdminReportItem, CommentDto, FollowedCatItem, MyCatItem } from '@catmap/shared';
import { CAT_STATUS_META } from '@catmap/shared';
import type { Viewer } from './cat';
import { toUserPublic, type PublicUserRow } from './user';

/**
 * 互动相关的序列化。
 *
 * 这一层的职责和 `serializers/cat.ts` 一样：把「谁能看到什么」集中在一处，
 * 各个 service 只管查数据，不再自己判断字段该不该给。
 */

export interface CommentRow {
  id: string;
  content: string;
  createdAt: Date;
  authorId: string;
  parentId: string | null;
  parent: { author: { displayName: string } } | null;
  author: PublicUserRow;
  likeCount: number;
}

/** 评论 DTO：`canDelete` 由「作者本人或管理员」决定，前端据此决定要不要渲染删除按钮 */
export function toCommentDto(row: CommentRow, viewer: Viewer): CommentDto {
  return {
    id: row.id,
    content: row.content,
    createdAt: row.createdAt.toISOString(),
    author: toUserPublic(row.author),
    parentId: row.parentId,
    replyToName: row.parent?.author.displayName ?? null,
    likeCount: row.likeCount,
    canDelete: viewer.userId === row.authorId || viewer.role === 'ADMIN',
  };
}

/** "我的标记"与"我关注的猫"共用的猫字段（含未过审内容，仅本人可见） */
export interface MyCatRow {
  id: string;
  name: string | null;
  status: keyof typeof CAT_STATUS_META;
  reviewStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'HIDDEN';
  reviewNote: string | null;
  likeCount: number;
  sightingCount: number;
  lastSeenAt: Date | null;
  createdAt: Date;
  campus: { code: string; name: string };
  sightings: Array<{ media: Array<{ media: { thumbUrl: string | null; url: string } }> }>;
}

function coverOf(cat: MyCatRow): string | null {
  const first = cat.sightings[0]?.media[0]?.media;
  return first ? (first.thumbUrl ?? first.url) : null;
}

export function toMyCatItem(cat: MyCatRow): MyCatItem {
  return {
    id: cat.id,
    name: cat.name,
    campusCode: cat.campus.code as MyCatItem['campusCode'],
    campusName: cat.campus.name,
    status: cat.status as MyCatItem['status'],
    reviewStatus: cat.reviewStatus,
    reviewNote: cat.reviewNote,
    coverUrl: coverOf(cat),
    sightingCount: cat.sightingCount,
    likeCount: cat.likeCount,
    lastSeenAt: cat.lastSeenAt?.toISOString() ?? null,
    createdAt: cat.createdAt.toISOString(),
  };
}

/** 关注列表项：`hasUpdate` = 关注之后这只猫又出现过 */
export function toFollowedCatItem(cat: MyCatRow, followedAt: Date): FollowedCatItem {
  return {
    ...toMyCatItem(cat),
    followedAt: followedAt.toISOString(),
    hasUpdate: cat.lastSeenAt !== null && cat.lastSeenAt.getTime() > followedAt.getTime(),
  };
}

/** 后台举报列表项 */
export interface ReportRow {
  id: string;
  targetType: AdminReportItem['targetType'];
  targetId: string;
  reason: AdminReportItem['reason'];
  detail: string | null;
  status: AdminReportItem['status'];
  createdAt: Date;
  resolutionNote: string | null;
  reporter: PublicUserRow;
}

export function toAdminReportItem(
  report: ReportRow,
  target: { title: string | null; path: string | null },
): AdminReportItem {
  return {
    id: report.id,
    targetType: report.targetType,
    targetId: report.targetId,
    reason: report.reason,
    detail: report.detail,
    status: report.status,
    createdAt: report.createdAt.toISOString(),
    reporter: toUserPublic(report.reporter),
    targetTitle: target.title,
    targetPath: target.path,
    resolutionNote: report.resolutionNote,
  };
}
