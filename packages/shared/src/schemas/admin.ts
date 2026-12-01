import { z } from 'zod';
import { LIMITS } from '../constants';
import { CAMPUS_CODES, REPORT_STATUSES, REVIEW_STATUSES, ROLES, USER_STATUSES, enumValues } from '../enums';
import { paginationSchema, uuidSchema } from './common';

/**
 * 后台的查询与操作参数。
 *
 * 这里刻意把「批量上限」和「理由必填」写在 schema 里而不是服务层：
 * 前端也能直接复用同一份规则做即时校验，两边不会出现
 * 「前端说能提交、后端说超限」这种扯皮。
 */

/** 审核队列筛选：默认看待审 */
export const reviewQueueQuerySchema = paginationSchema.extend({
  status: z.enum(enumValues(REVIEW_STATUSES)).default('PENDING'),
  campusCode: z.enum(enumValues(CAMPUS_CODES)).optional(),
});

export const REVIEW_ACTIONS = { APPROVE: 'APPROVE', REJECT: 'REJECT', HIDE: 'HIDE' } as const;

export const batchReviewSchema = z
  .object({
    ids: z
      .array(uuidSchema)
      .min(1, '至少选择一条')
      .max(LIMITS.reviewBatchMax, `一次最多处理 ${LIMITS.reviewBatchMax} 条`),
    action: z.enum(enumValues(REVIEW_ACTIONS)),
    reason: z.string().trim().max(LIMITS.reviewReasonMax, '理由最多 200 个字').optional(),
  })
  // 驳回和下架都必须说明原因：作者看到通知时至少知道错在哪，
  // 管理员之间事后追责也有据可查。
  .refine((v) => v.action === 'APPROVE' || (v.reason?.length ?? 0) > 0, {
    message: '驳回或下架必须填写理由',
    path: ['reason'],
  });

export type BatchReviewInput = z.input<typeof batchReviewSchema>;
export type BatchReviewPayload = z.output<typeof batchReviewSchema>;

export const adminUsersQuerySchema = paginationSchema.extend({
  /** 按昵称 / 邮箱 / 手机号模糊搜 */
  q: z.string().trim().max(40).optional(),
  status: z.enum(enumValues(USER_STATUSES)).optional(),
  role: z.enum(enumValues(ROLES)).optional(),
});

export type AdminUsersQuery = z.output<typeof adminUsersQuerySchema>;

export const adminStatsQuerySchema = z.object({
  /** 统计窗口天数，前端只给 7/30/90 三个选项 */
  days: z.coerce.number().int().min(1).max(365).default(30),
});

export type AdminStatsQuery = z.output<typeof adminStatsQuerySchema>;

export const adminSightingQuerySchema = reviewQueueQuerySchema.extend({
  kind: z.enum(['OBSERVATION', 'CHECKIN']).optional(),
});

/* ---------------------------------------------------------------- 通知 */

export const notificationListQuerySchema = paginationSchema.extend({
  /** "1"/"true" 都当 true —— query string 里布尔值总是字符串 */
  unreadOnly: z
    .union([z.boolean(), z.enum(['1', '0', 'true', 'false'])])
    .optional()
    .transform((v) => v === true || v === '1' || v === 'true'),
});

export type NotificationListQuery = z.output<typeof notificationListQuerySchema>;

/** 举报处理：状态只能是已处理/已驳回，可顺手把被举报内容下架或删评论 */
export const resolveReportSchema = z.object({
  status: z.enum(enumValues(REPORT_STATUSES)).refine((v) => v !== 'PENDING', '处理结果不能是待处理'),
  note: z.string().trim().max(LIMITS.reviewReasonMax).optional(),
  /**
   * 是否同时处置被举报内容：
   *   - 猫档案 / 观测 → 置为 HIDDEN；
   *   - 评论 → 软删除。
   * 默认不处置：很多举报是"信息有误"，需要作者自己改，直接下架会让好心人寒心。
   */
  hideTarget: z.boolean().optional(),
});
