import type { Prisma, User } from '@prisma/client';
import {
  isEmail,
  isPhone,
  normalizeIdentifier,
  type AuthResult,
  type AuthTokens,
  type LoginInput,
  type RegisterInput,
} from '@catmap/shared';
import { env } from '../../env';
import { ApiError } from '../../lib/api-error';
import { signAccessToken } from '../../lib/jwt';
import { checkLock, recordFailure, recordSuccess } from '../../lib/login-guard';
import { hashPassword, verifyPassword } from '../../lib/password';
import { prisma } from '../../lib/prisma';
import {
  issueRefreshToken,
  revokeAllForUser,
  revokeByRawToken,
  rotateRefreshToken,
  type TokenContext,
} from '../../lib/refresh-tokens';
import { toUserSelf } from '../../serializers/user';

/** 时间攻击防护：账号不存在时也做一次等价的 bcrypt 比较，避免通过响应时间枚举账号 */
let dummyHash: string | null = null;
async function getDummyHash(): Promise<string> {
  if (!dummyHash) dummyHash = await hashPassword(`dummy-${Math.random()}-password-1`);
  return dummyHash;
}

function buildTokens(user: Pick<User, 'id' | 'role'>, refreshToken: string): AuthTokens {
  const access = signAccessToken({ userId: user.id, role: user.role });
  return {
    accessToken: access.token,
    refreshToken,
    accessTokenExpiresIn: access.expiresIn,
    refreshTokenExpiresIn: env.REFRESH_TTL_DAYS * 24 * 3600,
  };
}

async function buildAuthResult(user: User, ctx: TokenContext): Promise<AuthResult> {
  const issued = await issueRefreshToken(user.id, ctx);
  return { user: toUserSelf(user), tokens: buildTokens(user, issued.raw) };
}

/** 从登录标识里推断手机号/邮箱两列，方便以后做"找回密码"与通知 */
function splitIdentifier(identifier: string): { phone: string | null; email: string | null } {
  if (isPhone(identifier)) return { phone: identifier, email: null };
  if (isEmail(identifier)) return { email: identifier, phone: null };
  return { phone: null, email: null };
}

/** 默认昵称：手机号取后 4 位、邮箱取 @ 前一段，并裁到合法字符集 */
function defaultDisplayName(identifier: string): string {
  const base = isPhone(identifier)
    ? `猫友${identifier.slice(-4)}`
    : `猫友${identifier.split('@')[0]?.slice(0, 8) || '同学'}`;
  return base.replace(/[^\u4e00-\u9fa5A-Za-z0-9_-]/g, '').slice(0, 32);
}

async function writeAudit(
  action: string,
  actorId: string | null,
  ctx: TokenContext,
  metadata?: Prisma.InputJsonValue,
): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        action,
        actorId,
        ip: ctx.ip?.slice(0, 45) ?? null,
        ...(metadata ? { metadata } : {}),
      },
    });
  } catch {
    // 审计写入失败不应该影响主流程
  }
}

export async function register(input: RegisterInput, ctx: TokenContext): Promise<AuthResult> {
  const identifier = normalizeIdentifier(input.identifier);
  const { phone, email } = splitIdentifier(identifier);

  const existing = await prisma.user.findUnique({
    where: { identifier },
    select: { id: true, deletedAt: true },
  });

  if (existing) {
    // 已注销账号占用了标识：明确提示，避免用户反复尝试
    if (existing.deletedAt) {
      throw new ApiError('IDENTIFIER_TAKEN', '该账号已注销，如需恢复请联系管理员');
    }
    throw new ApiError('IDENTIFIER_TAKEN');
  }

  const passwordHash = await hashPassword(input.password);
  const displayName = input.displayName ?? defaultDisplayName(identifier);

  try {
    const user = await prisma.user.create({
      data: {
        identifier,
        phone,
        email,
        passwordHash,
        displayName,
        studentNo: input.studentNo ?? null,
        enrollYear: input.enrollYear ?? null,
        role: 'USER',
        status: 'ACTIVE',
        lastLoginAt: new Date(),
      },
    });

    await writeAudit('auth.register', user.id, ctx, { identifierKind: phone ? 'phone' : 'email' });
    return buildAuthResult(user, ctx);
  } catch (err) {
    // 并发注册同一标识：唯一约束兜底
    if (err instanceof Error && 'code' in err && (err as { code?: string }).code === 'P2002') {
      const target = (err as { meta?: { target?: string[] } }).meta?.target ?? [];
      if (target.includes('studentNo')) {
        throw new ApiError('CONFLICT', '该学号已被其他账号使用');
      }
      throw new ApiError('IDENTIFIER_TAKEN');
    }
    throw err;
  }
}

export async function login(input: LoginInput, ctx: TokenContext): Promise<AuthResult> {
  const identifier = normalizeIdentifier(input.identifier);

  const lock = checkLock(identifier);
  if (lock.locked) {
    throw new ApiError(
      'TOO_MANY_REQUESTS',
      `密码错误次数过多，请 ${Math.ceil(lock.retryAfterSec / 60)} 分钟后再试`,
    );
  }

  const user = await prisma.user.findUnique({ where: { identifier } });

  if (!user) {
    await verifyPassword(input.password, await getDummyHash());
    recordFailure(identifier);
    throw new ApiError('INVALID_CREDENTIALS');
  }

  const matched = await verifyPassword(input.password, user.passwordHash);
  if (!matched) {
    recordFailure(identifier);
    throw new ApiError('INVALID_CREDENTIALS');
  }

  // 密码正确才暴露账号状态，避免"未登录就能探测某人是否被封"
  if (user.deletedAt || user.status === 'DELETED') throw new ApiError('ACCOUNT_DISABLED');
  if (user.status === 'BANNED') {
    throw new ApiError('ACCOUNT_BANNED', user.banReason ? `账号已被封禁：${user.banReason}` : undefined);
  }

  recordSuccess(identifier);

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  await writeAudit('auth.login', updated.id, ctx);
  return buildAuthResult(updated, ctx);
}

export async function refresh(rawRefreshToken: string, ctx: TokenContext): Promise<AuthResult> {
  const rotated = await rotateRefreshToken(rawRefreshToken, ctx);
  return {
    user: toUserSelf(rotated.user),
    tokens: buildTokens(rotated.user, rotated.raw),
  };
}

export async function logout(rawRefreshToken: string | undefined, userId?: string, ctx?: TokenContext): Promise<void> {
  if (rawRefreshToken) {
    await revokeByRawToken(rawRefreshToken);
    return;
  }
  // 没带 refresh token 时退化为"退出所有设备"
  if (userId) await revokeAllForUser(userId);
  if (userId && ctx) await writeAudit('auth.logout_all', userId, ctx);
}
