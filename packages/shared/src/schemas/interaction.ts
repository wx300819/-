import { z } from 'zod';
import { LIMITS } from '../constants';
import { REPORT_REASONS, REPORT_TARGET_TYPES, enumValues } from '../enums';
import { paginationSchema, uuidSchema } from './common';

/**
 * 互动（评论 / 举报 / 分享）的入参校验。
 *
 * 约束放在这里而不是视图里：输入框的 maxlength 只是体验，
 * 真正的边界必须由服务端 schema 兜住 —— curl 直调同样会被拦下来。
 */

/** 发表评论：内容 1~500 字；回复时带 parentId */
export const commentCreateSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, '评论不能为空')
    .max(LIMITS.commentMax, `评论最多 ${LIMITS.commentMax} 字`),
  /**
   * 回复某条评论时传它的 id。
   * 评论挂在猫还是观测上由 URL 决定（/cats/:id/comments 或 /sightings/:id/comments），
   * 不从 body 里再取一次，避免两个来源打架。
   */
  parentId: uuidSchema.nullish(),
});

export type CommentCreateInput = z.input<typeof commentCreateSchema>;
export type CommentCreatePayload = z.output<typeof commentCreateSchema>;

/** 评论列表只需要分页参数 */
export const commentListQuerySchema = paginationSchema;

/** 举报：同一个人对同一对象只能有一条记录（服务层做幂等，不报错） */
export const reportCreateSchema = z.object({
  targetType: z.enum(enumValues(REPORT_TARGET_TYPES)),
  targetId: uuidSchema,
  reason: z.enum(enumValues(REPORT_REASONS)),
  detail: z.string().trim().max(LIMITS.reportDetailMax).optional(),
});

export type ReportCreateInput = z.input<typeof reportCreateSchema>;
export type ReportCreatePayload = z.output<typeof reportCreateSchema>;

/**
 * 生成短链。
 *
 * 只接受站内路径：这个接口对外是公开可调的，如果允许任意 URL，
 * 它就会变成一个免费的短链跳板（被拿去发广告甚至钓鱼）。
 */
export const shortLinkCreateSchema = z.object({
  targetPath: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .refine((v) => v.startsWith('/'), '只能分享站内路径')
    .refine((v) => !v.startsWith('//'), '只能分享站内路径'),
  title: z.string().trim().max(120).optional(),
});

export type ShortLinkCreateInput = z.input<typeof shortLinkCreateSchema>;
export type ShortLinkCreatePayload = z.output<typeof shortLinkCreateSchema>;

/** 短链码：小写字母 + 数字，长度可配（目前 7 位） */
export const shortCodeParamSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[a-z0-9]{4,12}$/, '短链码不合法'),
});

/** 后台举报列表筛选 */
export const adminReportQuerySchema = paginationSchema.extend({
  status: z.enum(['PENDING', 'RESOLVED', 'DISMISSED']).optional(),
});

export type AdminReportQuery = z.output<typeof adminReportQuerySchema>;
