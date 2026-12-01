import { Router } from 'express';
import { z } from 'zod';
import {
  adminReportQuerySchema,
  adminSightingQuerySchema,
  adminStatsQuerySchema,
  adminUpdateUserSchema,
  adminUsersQuerySchema,
  batchReviewSchema,
  resolveReportSchema,
  reviewQueueQuerySchema,
  uuidSchema,
  type AdminStats,
  type AdminUserItem,
  type AdminCatReviewItem,
  type AdminReportItem,
  type AdminSightingReviewItem,
  type ApiSuccess,
  type Paginated,
  type ReviewBatchResult,
  type UserSelf,
} from '@catmap/shared';
import { asyncHandler } from '../../lib/async-handler';
import { parseWith } from '../../lib/validate';
import { requireAdmin, requireAuth } from '../../middleware/auth';
import { writeLimiter } from '../../middleware/rate-limit';
import * as admin from './admin.service';
import { listReports, resolveReport } from '../reports/reports.service';

export const adminRouter = Router();

const userParamSchema = z.object({ id: uuidSchema });
const reportParamSchema = z.object({ id: uuidSchema });

/**
 * 后台所有接口都要求「登录 + 管理员」。
 *
 * requireAdmin 内部还会再查一次库：token 里的 role 是签发时刻的快照，
 * 把某个管理员降级之后，他手上那张还没过期的 access token 不应该继续有权限。
 */
adminRouter.use('/admin', requireAuth, requireAdmin);

/* ------------------------------------------------ 审核队列 */

/** GET /api/v1/admin/reviews/cats —— 待审（或已审）的猫档案队列 */
adminRouter.get(
  '/admin/reviews/cats',
  asyncHandler(async (req, res) => {
    const query = parseWith(reviewQueueQuerySchema, req.query);
    const result = await admin.listCatReviews(query);
    const body: ApiSuccess<Paginated<AdminCatReviewItem>> = {
      ok: true,
      data: result,
      requestId: req.requestId,
    };
    res.json(body);
  }),
);

/** GET /api/v1/admin/reviews/sightings —— 待审观测队列（可只看待打卡） */
adminRouter.get(
  '/admin/reviews/sightings',
  asyncHandler(async (req, res) => {
    const query = parseWith(adminSightingQuerySchema, req.query);
    const result = await admin.listSightingReviews(query);
    const body: ApiSuccess<Paginated<AdminSightingReviewItem>> = {
      ok: true,
      data: result,
      requestId: req.requestId,
    };
    res.json(body);
  }),
);

/** POST /api/v1/admin/reviews/cats/batch —— 批量通过 / 驳回 / 下架猫档案 */
adminRouter.post(
  '/admin/reviews/cats/batch',
  writeLimiter,
  asyncHandler(async (req, res) => {
    const payload = parseWith(batchReviewSchema, req.body);
    const result = await admin.batchReviewCats(req.auth!.userId, payload);
    const body: ApiSuccess<ReviewBatchResult> = { ok: true, data: result, requestId: req.requestId };
    res.json(body);
  }),
);

/** POST /api/v1/admin/reviews/sightings/batch —— 批量处理观测；单条下架也走这里 */
adminRouter.post(
  '/admin/reviews/sightings/batch',
  writeLimiter,
  asyncHandler(async (req, res) => {
    const payload = parseWith(batchReviewSchema, req.body);
    const result = await admin.batchReviewSightings(req.auth!.userId, payload);
    const body: ApiSuccess<ReviewBatchResult> = { ok: true, data: result, requestId: req.requestId };
    res.json(body);
  }),
);

/* ------------------------------------------------ 用户管理 */

/** GET /api/v1/admin/users —— 用户列表（可按昵称/邮箱/手机号搜、按状态角色过滤） */
adminRouter.get(
  '/admin/users',
  asyncHandler(async (req, res) => {
    const query = parseWith(adminUsersQuerySchema, req.query);
    const result = await admin.listUsers(query);
    const body: ApiSuccess<Paginated<AdminUserItem>> = {
      ok: true,
      data: result,
      requestId: req.requestId,
    };
    res.json(body);
  }),
);

/** PATCH /api/v1/admin/users/:id —— 改角色 / 封禁 / 解封 / 手动标记学号已验证 */
adminRouter.patch(
  '/admin/users/:id',
  writeLimiter,
  asyncHandler(async (req, res) => {
    const { id } = parseWith(userParamSchema, req.params);
    const input = parseWith(adminUpdateUserSchema, req.body);
    const user = await admin.adminUpdateUser(req.auth!.userId, id, input);
    const body: ApiSuccess<UserSelf> = { ok: true, data: user, requestId: req.requestId };
    res.json(body);
  }),
);

/* ------------------------------------------------ 数据看板 */

/** GET /api/v1/admin/stats?days=30 —— 各校区标记数、绝育率、近 N 天新增 */
adminRouter.get(
  '/admin/stats',
  asyncHandler(async (req, res) => {
    const { days } = parseWith(adminStatsQuerySchema, req.query);
    const stats = await admin.getStats(days);
    const body: ApiSuccess<AdminStats> = { ok: true, data: stats, requestId: req.requestId };
    res.json(body);
  }),
);

/* ------------------------------------------------ 举报处理 */

/** GET /api/v1/admin/reports —— 举报队列（默认全部，可只看待处理） */
adminRouter.get(
  '/admin/reports',
  asyncHandler(async (req, res) => {
    const query = parseWith(adminReportQuerySchema, req.query);
    const result = await listReports(query);
    const body: ApiSuccess<Paginated<AdminReportItem>> = {
      ok: true,
      data: result,
      requestId: req.requestId,
    };
    res.json(body);
  }),
);

/**
 * PATCH /api/v1/admin/reports/:id —— 处理举报
 *
 * `hideTarget` 为 true 时顺手处置内容（猫/观测下架、评论删除）。
 * 不强制处置：很多举报只是"信息有误"，让作者自己改比直接下架更合适。
 */
adminRouter.patch(
  '/admin/reports/:id',
  writeLimiter,
  asyncHandler(async (req, res) => {
    const { id } = parseWith(reportParamSchema, req.params);
    const input = parseWith(resolveReportSchema, req.body);
    const report = await resolveReport(req.auth!.userId, id, input);
    const body: ApiSuccess<AdminReportItem> = { ok: true, data: report, requestId: req.requestId };
    res.json(body);
  }),
);
