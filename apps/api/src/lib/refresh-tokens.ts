import crypto from 'node:crypto';
import type { Prisma, RefreshToken, User } from '@prisma/client';
import { env } from '../env';
import { ApiError } from './api-error';
import { prisma } from './prisma';

/**
 * Refresh token 设计（轮换 + 家族吊销）：
 *
 *  - token 本体是 48 字节随机数，库中只存 sha256 —— 数据库泄露也无法直接冒用；
 *  - 每次 refresh 都签发新 token 并吊销旧的（rotation），旧 token 记录 replacedById；
 *  - 同一登录会话的所有"代"共享一个 family id；
 *  - 如果某个已吊销的 token 又被使用，说明它被窃取后重放 → 立刻吊销整个 family，
 *    把攻击者和真实用户一起踢下线，用户重新登录即可，攻击者拿到的 token 全废。
 */

const TOKEN_BYTES = 48;

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function generateRawToken(): string {
  return crypto.randomBytes(TOKEN_BYTES).toString('base64url');
}

export interface TokenContext {
  userAgent?: string | null;
  ip?: string | null;
}

export interface IssuedRefreshToken {
  raw: string;
  record: RefreshToken;
}

/** 登录成功后签发第一代 refresh token */
export async function issueRefreshToken(
  userId: string,
  ctx: TokenContext = {},
): Promise<IssuedRefreshToken> {
  const raw = generateRawToken();
  const expiresAt = new Date(Date.now() + env.REFRESH_TTL_DAYS * 24 * 3600 * 1000);

  const record = await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: hashToken(raw),
      family: crypto.randomUUID(),
      userAgent: ctx.userAgent?.slice(0, 300) ?? null,
      ip: ctx.ip?.slice(0, 45) ?? null,
      expiresAt,
    },
  });

  return { raw, record };
}

/** 吊销整个家族（检测到重放，或用户改密码/登出全部设备时调用） */
export async function revokeFamily(family: string): Promise<number> {
  const result = await prisma.refreshToken.updateMany({
    where: { family, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count;
}

/** 吊销某用户全部 refresh token */
export async function revokeAllForUser(userId: string): Promise<number> {
  const result = await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count;
}

export interface RotatedRefreshToken {
  raw: string;
  user: User;
}

/**
 * 用旧 refresh token 换新的一对 token。
 * 语义上"消费"旧 token：事务里同时吊销旧的、插入新的，避免并发请求都成功。
 */
export async function rotateRefreshToken(
  raw: string,
  ctx: TokenContext = {},
): Promise<RotatedRefreshToken> {
  const tokenHash = hashToken(raw);

  const existing = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!existing) throw new ApiError('REFRESH_TOKEN_INVALID');

  // 重放检测：已被吊销/已被替换的 token 再次出现
  if (existing.revokedAt || existing.replacedById) {
    await revokeFamily(existing.family);
    throw new ApiError('REFRESH_TOKEN_INVALID', '登录状态异常，请重新登录');
  }

  if (existing.expiresAt.getTime() <= Date.now()) {
    throw new ApiError('REFRESH_TOKEN_INVALID', '登录已过期，请重新登录');
  }

  const user = existing.user;
  if (user.deletedAt) throw new ApiError('ACCOUNT_DISABLED');
  if (user.status === 'BANNED') throw new ApiError('ACCOUNT_BANNED');

  const newRaw = generateRawToken();
  const expiresAt = new Date(Date.now() + env.REFRESH_TTL_DAYS * 24 * 3600 * 1000);

  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const created = await tx.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(newRaw),
        family: existing.family,
        userAgent: ctx.userAgent?.slice(0, 300) ?? existing.userAgent,
        ip: ctx.ip?.slice(0, 45) ?? existing.ip,
        expiresAt,
      },
    });
    await tx.refreshToken.update({
      where: { id: existing.id },
      data: { revokedAt: new Date(), replacedById: created.id },
    });
  });

  return { raw: newRaw, user };
}

/** 按原始 token 吊销（登出当前设备） */
export async function revokeByRawToken(raw: string): Promise<void> {
  const tokenHash = hashToken(raw);
  await prisma.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
