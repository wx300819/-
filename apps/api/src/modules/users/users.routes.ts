import { Router } from 'express';
import {
  changePasswordSchema,
  submitStudentNoSchema,
  updateProfileSchema,
  type ApiSuccess,
  type AuthResult,
  type UserPublic,
  type UserSelf,
} from '@catmap/shared';
import { asyncHandler } from '../../lib/async-handler';
import { parseWith } from '../../lib/validate';
import { optionalAuth, requireAuth } from '../../middleware/auth';
import { writeLimiter } from '../../middleware/rate-limit';
import * as usersService from './users.service';

export const usersRouter = Router();

/** GET /api/v1/users/me */
usersRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await usersService.getSelf(req.auth!.userId);
    const body: ApiSuccess<UserSelf> = { ok: true, data: user, requestId: req.requestId };
    res.json(body);
  }),
);

/** PATCH /api/v1/users/me */
usersRouter.patch(
  '/me',
  requireAuth,
  writeLimiter,
  asyncHandler(async (req, res) => {
    const input = parseWith(updateProfileSchema, req.body);
    const user = await usersService.updateProfile(req.auth!.userId, input);
    const body: ApiSuccess<UserSelf> = { ok: true, data: user, requestId: req.requestId };
    res.json(body);
  }),
);

/** POST /api/v1/users/me/password —— 改密码后返回新 token，前端无需重新登录 */
usersRouter.post(
  '/me/password',
  requireAuth,
  writeLimiter,
  asyncHandler(async (req, res) => {
    const input = parseWith(changePasswordSchema, req.body);
    const result = await usersService.changePassword(req.auth!.userId, input, {
      userAgent: req.header('user-agent') ?? null,
      ip: req.ip ?? null,
    });
    const body: ApiSuccess<AuthResult> = { ok: true, data: result, requestId: req.requestId };
    res.json(body);
  }),
);

/** POST /api/v1/users/me/student-no */
usersRouter.post(
  '/me/student-no',
  requireAuth,
  writeLimiter,
  asyncHandler(async (req, res) => {
    const input = parseWith(submitStudentNoSchema, req.body);
    const user = await usersService.submitStudentNo(req.auth!.userId, input);
    const body: ApiSuccess<UserSelf> = { ok: true, data: user, requestId: req.requestId };
    res.json(body);
  }),
);

/** GET /api/v1/users/:id —— 公开资料（分享页、猫卡片署名用） */
usersRouter.get(
  '/:id',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const user = await usersService.getPublicProfile(req.params.id);
    const body: ApiSuccess<UserPublic> = { ok: true, data: user, requestId: req.requestId };
    res.json(body);
  }),
);
