import { Router, type Request, type Response } from 'express';
import type { ApiSuccess, ShortLinkDto } from '@catmap/shared';
import { shortCodeParamSchema, shortLinkCreateSchema } from '@catmap/shared';
import { asyncHandler } from '../../lib/async-handler';
import { ApiError } from '../../lib/api-error';
import { parseWith, zodIssuesToFields } from '../../lib/validate';
import { optionalAuth } from '../../middleware/auth';
import { writeLimiter } from '../../middleware/rate-limit';
import type { Viewer } from '../../serializers/cat';
import { createShortLink, resolveShortLink } from './short-links.service';

/**
 * 短链。
 *
 * 生成接口允许访客调用（地图视角分享不需要登录），但限流；
 * 解析接口是公开的，前端 `/s/:code` 页面拿到 targetPath 后原地跳转。
 */
export const shortLinksRouter: Router = Router();

function viewerOf(req: Request): Viewer {
  if (!req.auth) return { userId: null, role: 'USER' };
  return { userId: req.auth.userId, role: req.auth.role };
}

function send<T>(req: Request, res: Response, data: T): void {
  const body: ApiSuccess<T> = { ok: true, data, requestId: req.requestId };
  res.json(body);
}

shortLinksRouter.post(
  '/short-links',
  optionalAuth,
  writeLimiter,
  asyncHandler(async (req, res) => {
    const parsed = shortLinkCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      throw ApiError.badRequest('分享参数不合法', zodIssuesToFields(parsed.error));
    }
    send<ShortLinkDto>(req, res, await createShortLink(viewerOf(req), parsed.data));
  }),
);

shortLinksRouter.get(
  '/short-links/:code',
  asyncHandler(async (req, res) => {
    const { code } = parseWith(shortCodeParamSchema, req.params);
    send<{ targetPath: string }>(req, res, await resolveShortLink(code));
  }),
);
