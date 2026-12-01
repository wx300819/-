import { Router } from 'express';
import { z } from 'zod';
import {
  notificationListQuerySchema,
  uuidSchema,
  type ApiSuccess,
  type NotificationDto,
  type NotificationList,
} from '@catmap/shared';
import { asyncHandler } from '../../lib/async-handler';
import { parseWith } from '../../lib/validate';
import { requireAuth } from '../../middleware/auth';
import * as notifications from './notifications.service';

export const notificationsRouter = Router();

const notificationParamSchema = z.object({ id: uuidSchema });

/**
 * GET /api/v1/notifications —— 我的通知
 *
 * 未读总数是 users.unreadNotificationCount 的冗余值，这里返回的 unreadCount
 * 是「当前这一页的数据源里真实的未读数」，两者正常情况下一致；不一致时以前者为准
 * （前端小红点用 /auth/me 里的字段）。
 */
notificationsRouter.get(
  '/notifications',
  requireAuth,
  asyncHandler(async (req, res) => {
    const query = parseWith(notificationListQuerySchema, req.query);
    const result = await notifications.listNotifications(req.auth!.userId, query);
    const body: ApiSuccess<NotificationList> = { ok: true, data: result, requestId: req.requestId };
    res.json(body);
  }),
);

/** POST /api/v1/notifications/read-all —— 全部标记已读（放在 :id 之前，避免被当成 id） */
notificationsRouter.post(
  '/notifications/read-all',
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await notifications.markAllNotificationsRead(req.auth!.userId);
    const body: ApiSuccess<{ updated: number }> = {
      ok: true,
      data: result,
      requestId: req.requestId,
    };
    res.json(body);
  }),
);

/** POST /api/v1/notifications/:id/read —— 单条已读（幂等） */
notificationsRouter.post(
  '/notifications/:id/read',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id } = parseWith(notificationParamSchema, req.params);
    const notification = await notifications.markNotificationRead(req.auth!.userId, id);
    const body: ApiSuccess<NotificationDto> = {
      ok: true,
      data: notification,
      requestId: req.requestId,
    };
    res.json(body);
  }),
);
