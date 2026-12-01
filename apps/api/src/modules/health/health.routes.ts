import { Router } from 'express';
import type { ApiSuccess, HealthResult } from '@catmap/shared';
import { asyncHandler } from '../../lib/async-handler';
import { prisma } from '../../lib/prisma';

export const healthRouter = Router();

const startedAt = Date.now();

/** GET /api/v1/health —— 容器健康检查与"后端起来了没"自检 */
healthRouter.get(
  '/health',
  asyncHandler(async (req, res) => {
    let db: HealthResult['db'] = 'up';
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      db = 'down';
    }

    const data: HealthResult = {
      status: db === 'up' ? 'ok' : 'degraded',
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      db,
      version: process.env.npm_package_version ?? '0.2.0',
    };
    const body: ApiSuccess<HealthResult> = { ok: true, data, requestId: req.requestId };
    res.status(db === 'up' ? 200 : 503).json(body);
  }),
);
