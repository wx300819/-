import { Router, type Request, type Response } from 'express';
import type { ApiSuccess, CommentDto, CommentList } from '@catmap/shared';
import { commentCreateSchema, commentListQuerySchema, uuidSchema } from '@catmap/shared';
import { asyncHandler } from '../../lib/async-handler';
import { ApiError } from '../../lib/api-error';
import { parseWith, zodIssuesToFields } from '../../lib/validate';
import { requireAuth } from '../../middleware/auth';
import { writeLimiter } from '../../middleware/rate-limit';
import type { Viewer } from '../../serializers/cat';
import { createComment, deleteComment, listComments, resolveTarget } from './comments.service';

/**
 * 评论路由。
 *
 * 路径用 `/cats/:id/comments` 与 `/sightings/:id/comments` 两套，
 * 而不是 `/comments?targetType=cat&targetId=...`：
 * 前者在日志、缓存和前端拼 URL 时更直观，也方便以后按对象做限流。
 */
export const commentsRouter: Router = Router();

/** 未登录也要能看评论：分享页打开时得能读到讨论 */
function viewerOf(req: Request): Viewer {
  if (!req.auth) return { userId: null, role: 'USER' };
  return { userId: req.auth.userId, role: req.auth.role };
}

function send<T>(req: Request, res: Response, data: T): void {
  const body: ApiSuccess<T> = { ok: true, data, requestId: req.requestId };
  res.json(body);
}

/** 路径参数里的 uuid：不合法时统一 400，而不是让 Prisma 抛数据库错误 */
function uuidParam(req: Request): string {
  return uuidSchema.parse(req.params.id);
}

commentsRouter.get(
  '/cats/:id/comments',
  asyncHandler(async (req, res) => {
    const query = parseWith(commentListQuerySchema, req.query);
    const viewer = viewerOf(req);
    const target = await resolveTarget('cat', uuidParam(req), viewer);
    send<CommentList>(req, res, await listComments(target, viewer, query.page, query.pageSize));
  }),
);

commentsRouter.post(
  '/cats/:id/comments',
  requireAuth,
  writeLimiter,
  asyncHandler(async (req, res) => {
    const parsed = commentCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      throw ApiError.badRequest('评论内容不合法', zodIssuesToFields(parsed.error));
    }
    const viewer = viewerOf(req);
    const comment = await createComment('cat', uuidParam(req), viewer, parsed.data);
    const body: ApiSuccess<CommentDto> = { ok: true, data: comment, requestId: req.requestId };
    res.status(201).json(body);
  }),
);

commentsRouter.get(
  '/sightings/:id/comments',
  asyncHandler(async (req, res) => {
    const query = parseWith(commentListQuerySchema, req.query);
    const viewer = viewerOf(req);
    const target = await resolveTarget('sighting', uuidParam(req), viewer);
    send<CommentList>(req, res, await listComments(target, viewer, query.page, query.pageSize));
  }),
);

commentsRouter.post(
  '/sightings/:id/comments',
  requireAuth,
  writeLimiter,
  asyncHandler(async (req, res) => {
    const parsed = commentCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      throw ApiError.badRequest('评论内容不合法', zodIssuesToFields(parsed.error));
    }
    const viewer = viewerOf(req);
    const comment = await createComment('sighting', uuidParam(req), viewer, parsed.data);
    const body: ApiSuccess<CommentDto> = { ok: true, data: comment, requestId: req.requestId };
    res.status(201).json(body);
  }),
);

commentsRouter.delete(
  '/comments/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const viewer = viewerOf(req);
    const result = await deleteComment(viewer, uuidParam(req));
    send<{ deleted: number }>(req, res, result);
  }),
);
