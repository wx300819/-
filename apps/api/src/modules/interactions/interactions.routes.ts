import { Router, type Request, type Response } from 'express';
import type { ApiSuccess, CheckinResult, ToggleResult } from '@catmap/shared';
import { uuidSchema } from '@catmap/shared';
import { asyncHandler } from '../../lib/async-handler';
import { requireAuth } from '../../middleware/auth';
import { writeLimiter } from '../../middleware/rate-limit';
import type { Viewer } from '../../serializers/cat';
import { checkinToday, toggleFollow, toggleLike } from './interactions.service';

/**
 * 点赞 / 关注 / 打卡。
 *
 * 三个都是"对某只猫做一件事"，所以挂在 `/cats/:id/...` 下，
 * 而不是自成一套 `/likes`、`/follows` 资源 —— 前端只需要知道猫的 id。
 */
export const interactionsRouter: Router = Router();

/** requireAuth 之后 req.auth 一定存在，这里只做类型收窄 */
function viewerOf(req: Request): Viewer {
  if (!req.auth) throw new Error('requireAuth 之后不应出现空 auth');
  return { userId: req.auth.userId, role: req.auth.role };
}

function send<T>(req: Request, res: Response, data: T): void {
  const body: ApiSuccess<T> = { ok: true, data, requestId: req.requestId };
  res.json(body);
}

/** 点赞：重复调用 = 取消点赞，返回操作后的状态与总数 */
interactionsRouter.post(
  '/cats/:id/like',
  requireAuth,
  writeLimiter,
  asyncHandler(async (req, res) => {
    const catId = uuidSchema.parse(req.params.id);
    send<ToggleResult>(req, res, await toggleLike(viewerOf(req), catId));
  }),
);

/** 关注：重复调用 = 取消关注 */
interactionsRouter.post(
  '/cats/:id/follow',
  requireAuth,
  writeLimiter,
  asyncHandler(async (req, res) => {
    const catId = uuidSchema.parse(req.params.id);
    send<ToggleResult>(req, res, await toggleFollow(viewerOf(req), catId));
  }),
);

/** 打卡：「我今天也见到它了」，每猫每人每日一次，幂等 */
interactionsRouter.post(
  '/cats/:id/checkin',
  requireAuth,
  writeLimiter,
  asyncHandler(async (req, res) => {
    const catId = uuidSchema.parse(req.params.id);
    send<CheckinResult>(req, res, await checkinToday(viewerOf(req), catId));
  }),
);
