import { Router, type Request, type Response } from 'express';
import type { ApiSuccess, ReportCreatedResult } from '@catmap/shared';
import { reportCreateSchema } from '@catmap/shared';
import { asyncHandler } from '../../lib/async-handler';
import { ApiError } from '../../lib/api-error';
import { zodIssuesToFields } from '../../lib/validate';
import { requireAuth } from '../../middleware/auth';
import { writeLimiter } from '../../middleware/rate-limit';
import type { Viewer } from '../../serializers/cat';
import { createReport } from './reports.service';

/**
 * 用户侧举报入口。
 *
 * 后台的举报列表与处理放在 `modules/admin/admin.routes.ts`：
 * 它们共用 `/admin` 前缀与管理员守卫，拆开写反而多一层转发。
 */
export const reportsRouter: Router = Router();

function viewerOf(req: Request): Viewer {
  if (!req.auth) throw new Error('requireAuth 之后不应出现空 auth');
  return { userId: req.auth.userId, role: req.auth.role };
}

reportsRouter.post(
  '/reports',
  requireAuth,
  writeLimiter,
  asyncHandler(async (req, res) => {
    const parsed = reportCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      throw ApiError.badRequest('举报参数不合法', zodIssuesToFields(parsed.error));
    }
    const result = await createReport(viewerOf(req), parsed.data);
    const body: ApiSuccess<ReportCreatedResult> = {
      ok: true,
      data: result,
      requestId: req.requestId,
    };
    res.status(result.duplicate ? 200 : 201).json(body);
  }),
);
