import { Router } from 'express';
import {
  catIdParamSchema,
  catListQuerySchema,
  catMapQuerySchema,
  catSightingsQuerySchema,
  createCatSchema,
  createSightingSchema,
  updateCatSchema,
  type ApiSuccess,
  type CatCreatedResult,
  type CatDetail,
  type CatMapResult,
  type CatMapPoint,
  type Paginated,
  type SightingCreatedResult,
} from '@catmap/shared';
import { asyncHandler } from '../../lib/async-handler';
import { parseWith } from '../../lib/validate';
import { optionalAuth, requireAuth } from '../../middleware/auth';
import { writeLimiter } from '../../middleware/rate-limit';
import { anonymousViewer, type Viewer } from '../../serializers/cat';
import * as catsService from './cats.service';
import * as catsWrite from './cats.write.service';

export const catsRouter = Router();

/** 从请求里取出「谁在看」；没有 token 就是访客 */
function viewerOf(req: { auth?: { userId: string; role: 'USER' | 'ADMIN' } }): Viewer {
  return req.auth ? { userId: req.auth.userId, role: req.auth.role } : anonymousViewer;
}

/**
 * GET /api/v1/cats/map —— 视野内的猫（地图用）
 *
 * 必须注册在 /cats/:id 之前，否则 "map" 会被当成一个猫 id 去查。
 */
catsRouter.get(
  '/cats/map',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const query = parseWith(catMapQuerySchema, req.query);
    const result = await catsService.listCatsInViewport(query, viewerOf(req));
    const body: ApiSuccess<CatMapResult> = { ok: true, data: result, requestId: req.requestId };
    res.json(body);
  }),
);

/** GET /api/v1/cats —— 列表视图（分页，支持按距离/最新排序） */
catsRouter.get(
  '/cats',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const query = parseWith(catListQuerySchema, req.query);
    const result = await catsService.listCats(query, viewerOf(req));
    const body: ApiSuccess<Paginated<CatMapPoint>> = {
      ok: true,
      data: result,
      requestId: req.requestId,
    };
    res.json(body);
  }),
);

/** GET /api/v1/cats/:id —— 档案详情 + 观测时间线第一页 */
catsRouter.get(
  '/cats/:id',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { id } = parseWith(catIdParamSchema, req.params);
    const { page, pageSize } = parseWith(catSightingsQuerySchema, req.query);
    const detail = await catsService.getCatDetail(id, viewerOf(req), page, pageSize);
    const body: ApiSuccess<CatDetail> = { ok: true, data: detail, requestId: req.requestId };
    res.json(body);
  }),
);

/* ------------------------------ 以下都需要登录 ------------------------------ */

/** 写接口的「谁在写」；requireAuth 已经保证一定有 auth */
function authViewerOf(req: { auth?: { userId: string; role: 'USER' | 'ADMIN' } }): Viewer {
  return { userId: req.auth?.userId ?? null, role: req.auth?.role ?? 'USER' };
}

/**
 * POST /api/v1/cats —— 新建档案 + 首次观测（一次提交，一个事务）
 *
 * 状态码 201，正文里带 reviewStatus：开了自动过审就是 APPROVED（地图立刻可见），
 * 否则是 PENDING，前端要明确告诉用户「已提交，等待审核」而不是假装成功。
 */
catsRouter.post(
  '/cats',
  requireAuth,
  writeLimiter,
  asyncHandler(async (req, res) => {
    const payload = parseWith(createCatSchema, req.body);
    const result = await catsWrite.createCat(authViewerOf(req), payload);
    const body: ApiSuccess<CatCreatedResult> = { ok: true, data: result, requestId: req.requestId };
    res.status(201).json(body);
  }),
);

/** POST /api/v1/cats/:id/sightings —— 给已有猫追加一次观测 */
catsRouter.post(
  '/cats/:id/sightings',
  requireAuth,
  writeLimiter,
  asyncHandler(async (req, res) => {
    const { id } = parseWith(catIdParamSchema, req.params);
    const payload = parseWith(createSightingSchema, req.body);
    const result = await catsWrite.addSighting(authViewerOf(req), id, payload);
    const body: ApiSuccess<SightingCreatedResult> = {
      ok: true,
      data: result,
      requestId: req.requestId,
    };
    res.status(201).json(body);
  }),
);

/** PATCH /api/v1/cats/:id —— 编辑档案（编辑后重新进入审核） */
catsRouter.patch(
  '/cats/:id',
  requireAuth,
  writeLimiter,
  asyncHandler(async (req, res) => {
    const { id } = parseWith(catIdParamSchema, req.params);
    const payload = parseWith(updateCatSchema, req.body);
    const result = await catsWrite.updateCat(authViewerOf(req), id, payload);
    const body: ApiSuccess<{ reviewStatus: string; status: string }> = {
      ok: true,
      data: result,
      requestId: req.requestId,
    };
    res.json(body);
  }),
);

/** DELETE /api/v1/cats/:id —— 软删除档案（时间线保留，误删可恢复） */
catsRouter.delete(
  '/cats/:id',
  requireAuth,
  writeLimiter,
  asyncHandler(async (req, res) => {
    const { id } = parseWith(catIdParamSchema, req.params);
    await catsWrite.deleteCat(authViewerOf(req), id);
    const body: ApiSuccess<{ deleted: true }> = {
      ok: true,
      data: { deleted: true },
      requestId: req.requestId,
    };
    res.json(body);
  }),
);
