import { Router } from 'express';
import {
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema,
  type ApiSuccess,
  type AuthResult,
  type UserSelf,
} from '@catmap/shared';
import { asyncHandler } from '../../lib/async-handler';
import { ApiError } from '../../lib/api-error';
import { parseWith } from '../../lib/validate';
import { prisma } from '../../lib/prisma';
import { optionalAuth, requireAuth } from '../../middleware/auth';
import { loginLimiter, registerLimiter, refreshLimiter } from '../../middleware/rate-limit';
import { toUserSelf } from '../../serializers/user';
import * as authService from './auth.service';

export const authRouter = Router();

function ctxOf(req: { header: (n: string) => string | undefined; ip?: string | null }) {
  return { userAgent: req.header('user-agent') ?? null, ip: req.ip ?? null };
}

/** POST /api/v1/auth/register —— 注册并直接登录 */
authRouter.post(
  '/register',
  registerLimiter,
  asyncHandler(async (req, res) => {
    const input = parseWith(registerSchema, req.body);
    const result = await authService.register(input, ctxOf(req));
    const body: ApiSuccess<AuthResult> = { ok: true, data: result, requestId: req.requestId };
    res.status(201).json(body);
  }),
);

/** POST /api/v1/auth/login */
authRouter.post(
  '/login',
  loginLimiter,
  asyncHandler(async (req, res) => {
    const input = parseWith(loginSchema, req.body);
    const result = await authService.login(input, ctxOf(req));
    const body: ApiSuccess<AuthResult> = { ok: true, data: result, requestId: req.requestId };
    res.json(body);
  }),
);

/** POST /api/v1/auth/refresh —— 轮换 refresh token */
authRouter.post(
  '/refresh',
  refreshLimiter,
  asyncHandler(async (req, res) => {
    const input = parseWith(refreshSchema, req.body);
    const result = await authService.refresh(input.refreshToken, ctxOf(req));
    const body: ApiSuccess<AuthResult> = { ok: true, data: result, requestId: req.requestId };
    res.json(body);
  }),
);

/** POST /api/v1/auth/logout —— 吊销当前 refresh token（也可凭 access token 退出全部设备） */
authRouter.post(
  '/logout',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const input = parseWith(logoutSchema, req.body ?? {});
    await authService.logout(input.refreshToken, req.auth?.userId, ctxOf(req));
    const body: ApiSuccess<{ loggedOut: true }> = {
      ok: true,
      data: { loggedOut: true },
      requestId: req.requestId,
    };
    res.json(body);
  }),
);

/** GET /api/v1/auth/me —— 前端启动时用它恢复登录态 */
authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.auth!.userId } });
    if (!user) throw new ApiError('NOT_FOUND', '用户不存在');
    const body: ApiSuccess<{ user: UserSelf }> = {
      ok: true,
      data: { user: toUserSelf(user) },
      requestId: req.requestId,
    };
    res.json(body);
  }),
);
