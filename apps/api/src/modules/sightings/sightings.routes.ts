import { Router } from 'express';
import {
  sightingIdParamSchema,
  updateSightingSchema,
  type ApiSuccess,
  type SightingEditDto,
} from '@catmap/shared';
import { asyncHandler } from '../../lib/async-handler';
import { parseWith } from '../../lib/validate';
import { requireAuth } from '../../middleware/auth';
import { writeLimiter } from '../../middleware/rate-limit';
import type { Viewer } from '../../serializers/cat';
import * as catsWrite from '../cats/cats.write.service';
import * as sightingsService from './sightings.service';

/**
 * 观测记录的编辑/删除接口。
 *
 * 单独一个 router：/sightings/:id 不属于某只猫的路径，
 * 但权限规则与档案一脉相承（作者本人或管理员）。
 */
export const sightingsRouter = Router();

function authViewerOf(req: { auth?: { userId: string; role: 'USER' | 'ADMIN' } }): Viewer {
  return { userId: req.auth?.userId ?? null, role: req.auth?.role ?? 'USER' };
}

/** GET /api/v1/sightings/:id —— 编辑页回填（作者或管理员） */
sightingsRouter.get(
  '/sightings/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id } = parseWith(sightingIdParamSchema, req.params);
    const data = await sightingsService.getSightingForEdit(authViewerOf(req), id);
    const body: ApiSuccess<SightingEditDto> = { ok: true, data, requestId: req.requestId };
    res.json(body);
  }),
);

/** PATCH /api/v1/sightings/:id —— 修改自己提交的观测（改完重新进入审核） */
sightingsRouter.patch(
  '/sightings/:id',
  requireAuth,
  writeLimiter,
  asyncHandler(async (req, res) => {
    const { id } = parseWith(sightingIdParamSchema, req.params);
    const payload = parseWith(updateSightingSchema, req.body);
    const result = await catsWrite.updateSighting(authViewerOf(req), id, payload);
    const body: ApiSuccess<{ reviewStatus: string }> = {
      ok: true,
      data: result,
      requestId: req.requestId,
    };
    res.json(body);
  }),
);

/** DELETE /api/v1/sightings/:id —— 软删除观测，并重算档案上的最近观测时间与计数 */
sightingsRouter.delete(
  '/sightings/:id',
  requireAuth,
  writeLimiter,
  asyncHandler(async (req, res) => {
    const { id } = parseWith(sightingIdParamSchema, req.params);
    await catsWrite.deleteSighting(authViewerOf(req), id);
    const body: ApiSuccess<{ deleted: true }> = {
      ok: true,
      data: { deleted: true },
      requestId: req.requestId,
    };
    res.json(body);
  }),
);
