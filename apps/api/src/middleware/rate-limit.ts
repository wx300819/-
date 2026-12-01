import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import type { ApiFailure } from '@catmap/shared';

function tooMany(req: Request): ApiFailure {
  return {
    ok: false,
    error: { code: 'TOO_MANY_REQUESTS', message: '操作太频繁，请稍后再试' },
    requestId: req.requestId ?? 'unknown',
  };
}

/**
 * 限流策略按接口的"被爆破价值"分档。
 * 注意：默认内存存储只对单实例有效；将来多副本时要换 Redis store。
 */
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req: Request, res: Response, _next: NextFunction) => {
    res.status(429).json(tooMany(req));
  },
});

export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req: Request, res: Response, _next: NextFunction) => {
    res.status(429).json(tooMany(req));
  },
});

export const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req: Request, res: Response, _next: NextFunction) => {
    res.status(429).json(tooMany(req));
  },
});

export const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req: Request, res: Response, _next: NextFunction) => {
    res.status(429).json(tooMany(req));
  },
});
