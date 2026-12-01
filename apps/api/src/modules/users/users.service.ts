import type { User } from '@prisma/client';
import type {
  ChangePasswordInput,
  AuthResult,
  SubmitStudentNoInput,
  UpdateProfileInput,
  UserPublic,
  UserSelf,
} from '@catmap/shared';
import { env } from '../../env';
import { ApiError } from '../../lib/api-error';
import { signAccessToken } from '../../lib/jwt';
import { hashPassword, verifyPassword } from '../../lib/password';
import { prisma } from '../../lib/prisma';
import { issueRefreshToken, revokeAllForUser, type TokenContext } from '../../lib/refresh-tokens';
import { toUserPublic, toUserSelf } from '../../serializers/user';

async function findSelf(userId: string): Promise<User> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.deletedAt) throw new ApiError('NOT_FOUND', '用户不存在或已注销');
  return user;
}

export async function getSelf(userId: string): Promise<UserSelf> {
  return toUserSelf(await findSelf(userId));
}

export async function updateProfile(userId: string, input: UpdateProfileInput): Promise<UserSelf> {
  const user = await findSelf(userId);

  let avatarUrl: string | null | undefined;
  if (input.avatarMediaId !== undefined) {
    if (input.avatarMediaId === null) {
      avatarUrl = null;
    } else {
      // 只能用自己的图片当头像：防止把别人的图片挂上去
      const media = await prisma.media.findFirst({
        where: { id: input.avatarMediaId, ownerId: user.id },
        select: { url: true },
      });
      if (!media) throw new ApiError('VALIDATION_FAILED', '头像文件不存在或不属于你', { avatarMediaId: '头像文件不存在' });
      avatarUrl = media.url;
    }
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
      ...(input.enrollYear !== undefined ? { enrollYear: input.enrollYear } : {}),
      ...(input.defaultLocationPrivacy !== undefined
        ? { defaultLocationPrivacy: input.defaultLocationPrivacy }
        : {}),
      ...(avatarUrl !== undefined ? { avatarUrl } : {}),
    },
  });

  return toUserSelf(updated);
}

/** 改密码：吊销全部既有会话，然后给当前设备签发新的一对 token */
export async function changePassword(
  userId: string,
  input: ChangePasswordInput,
  ctx: TokenContext,
): Promise<AuthResult> {
  const user = await findSelf(userId);

  const matched = await verifyPassword(input.oldPassword, user.passwordHash);
  if (!matched) throw new ApiError('PASSWORD_MISMATCH');

  const passwordHash = await hashPassword(input.newPassword);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });

  // 改密码是账号被盗时的标准动作：踢掉所有其他设备
  await revokeAllForUser(user.id);
  const issued = await issueRefreshToken(user.id, ctx);
  const access = signAccessToken({ userId: user.id, role: user.role });

  try {
    await prisma.auditLog.create({
      data: { action: 'user.change_password', actorId: user.id, ip: ctx.ip?.slice(0, 45) ?? null },
    });
  } catch {
    /* 审计失败不影响主流程 */
  }

  return {
    user: toUserSelf(user),
    tokens: {
      accessToken: access.token,
      refreshToken: issued.raw,
      accessTokenExpiresIn: access.expiresIn,
      refreshTokenExpiresIn: env.REFRESH_TTL_DAYS * 24 * 3600,
    },
  };
}

/**
 * 提交学号认证。
 * 学号只入库、不展示，等管理员人工核验（R1 决策 D7：不显示学号与真名，
 * 只显示"已认证"徽章 + 入学年份）。
 */
export async function submitStudentNo(userId: string, input: SubmitStudentNoInput): Promise<UserSelf> {
  const user = await findSelf(userId);
  const studentNo = input.studentNo?.trim();
  if (!studentNo) throw new ApiError('VALIDATION_FAILED', '请输入学号', { studentNo: '请输入学号' });

  const taken = await prisma.user.findFirst({
    where: { studentNo, id: { not: user.id } },
    select: { id: true },
  });
  if (taken) throw new ApiError('CONFLICT', '该学号已被其他账号绑定');

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      studentNo,
      studentNoVerified: false, // 需管理员核验
      ...(input.enrollYear !== undefined ? { enrollYear: input.enrollYear } : {}),
    },
  });

  return toUserSelf(updated);
}

/** 公开资料：任何人可见，但不含联系方式 */
export async function getPublicProfile(userId: string): Promise<UserPublic> {
  const user = await prisma.user.findFirst({
    where: { id: userId, deletedAt: null },
    select: {
      id: true,
      displayName: true,
      avatarUrl: true,
      studentNoVerified: true,
      enrollYear: true,
      createdAt: true,
      status: true,
    },
  });

  if (!user || user.status !== 'ACTIVE') throw new ApiError('NOT_FOUND', '用户不存在');

  const publicCatCount = await prisma.cat.count({
    where: { createdById: user.id, reviewStatus: 'APPROVED', deletedAt: null },
  });

  return toUserPublic(user, { publicCatCount });
}
