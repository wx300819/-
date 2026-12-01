import { Router, type Request, type Response } from 'express';
import type { ApiSuccess, FollowedCatItem, MyCatList, Paginated } from '@catmap/shared';
import { paginationSchema } from '@catmap/shared';
import { asyncHandler } from '../../lib/async-handler';
import { parseWith } from '../../lib/validate';
import { requireAuth } from '../../middleware/auth';
import { listMyCats, listMyFollows } from './me.service';

/**
 * 「我的」页面的两个列表。
 *
 * 路径用 `/me/cats`、`/me/follows`，而不是 `/users/me/cats`：
 * 短一条、且这两个接口永远只查"自己"，不需要 id，放在 `/users/:id` 下反而容易
 * 让人误以为可以查别人。
 */
export const meRouter: Router = Router();

function userIdOf(req: Request): string {
  if (!req.auth) throw new Error('requireAuth 之后不应出现空 auth');
  return req.auth.userId;
}

function send<T>(req: Request, res: Response, data: T): void {
  const body: ApiSuccess<T> = { ok: true, data, requestId: req.requestId };
  res.json(body);
}

/** 我上传的猫（含待审 / 已驳回，带驳回理由） */
meRouter.get(
  '/me/cats',
  requireAuth,
  asyncHandler(async (req, res) => {
    const query = parseWith(paginationSchema, req.query);
    send<MyCatList>(req, res, await listMyCats(userIdOf(req), query.page, query.pageSize));
  }),
);

/** 我关注的猫 */
meRouter.get(
  '/me/follows',
  requireAuth,
  asyncHandler(async (req, res) => {
    const query = parseWith(paginationSchema, req.query);
    send<Paginated<FollowedCatItem>>(
      req,
      res,
      await listMyFollows(userIdOf(req), query.page, query.pageSize),
    );
  }),
);
