import type { NextFunction, Request, Response } from 'express';
import type { Role } from '@catmap/shared';
import { ApiError } from '../lib/api-error';
import { verifyAccessToken } from '../lib/jwt';
import { prisma } from '../lib/prisma';

function extractBearer(req: Request): string | null {
  const header = req.header('authorization');
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) return null;
  return token.trim();
}

/**
 * 解析 token 并落库校验用户状态。
 *
 * 为什么每个请求都查一次库：封禁/注销必须立即生效。access token 有 15 分钟有效期，
 * 如果只信 token 里的 role，被封的人还能继续上传 15 分钟。这个量级（校园站）
 * 每次请求一条主键查询完全可以接受。
 */
async function resolveAuth(req: Request): Promise<{ userId: string; role: Role } | null> {
  const token = extractBearer(req);
  if (!token) return null;

  const payload = verifyAccessToken(token);
  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, role: true, status: true, deletedAt: true },
  });

  if (!user || user.deletedAt) throw new ApiError('UNAUTHORIZED', '账号不存在或已注销');
  if (user.status === 'BANNED') throw new ApiError('ACCOUNT_BANNED');
  if (user.status === 'DELETED') throw new ApiError('ACCOUNT_DISABLED');

  return { userId: user.id, role: user.role };
}

/** 必须登录 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const auth = await resolveAuth(req);
    if (!auth) throw new ApiError('UNAUTHORIZED');
    req.auth = auth;
    next();
  } catch (err) {
    next(err);
  }
}

/** 可选登录：访客也能访问，登录了就能拿到更多字段（比如精确坐标） */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const auth = await resolveAuth(req);
    if (auth) req.auth = auth;
    next();
  } catch (err) {
    // token 过期/无效时静默降级为访客；被封禁这类硬错误继续抛
    if (err instanceof ApiError && err.code === 'ACCOUNT_BANNED') return next(err);
    next();
  }
}

/** 必须是管理员 */
export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (req.auth?.role !== 'ADMIN') {
    next(new ApiError('FORBIDDEN', '需要管理员权限'));
    return;
  }
  next();
}
