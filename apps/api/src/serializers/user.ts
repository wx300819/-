import type { User } from '@prisma/client';
import type { UserPublic, UserSelf } from '@catmap/shared';

/** 学号脱敏：只给本人看前 2 后 2，用于确认"填的是不是自己的学号" */
export function maskStudentNo(studentNo: string | null): string | null {
  if (!studentNo) return null;
  if (studentNo.length <= 4) return '*'.repeat(studentNo.length);
  return `${studentNo.slice(0, 2)}${'*'.repeat(Math.max(2, studentNo.length - 4))}${studentNo.slice(-2)}`;
}

/**
 * 本人视角。
 * 注意这里只接收完整的 User 实体，且**永远不输出 studentNo 明文**。
 */
export function toUserSelf(user: User): UserSelf {
  return {
    id: user.id,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    role: user.role,
    status: user.status,
    email: user.email,
    phone: user.phone,
    hasStudentNo: Boolean(user.studentNo),
    studentNoMasked: maskStudentNo(user.studentNo),
    studentNoVerified: user.studentNoVerified,
    enrollYear: user.enrollYear,
    defaultLocationPrivacy: user.defaultLocationPrivacy,
    createdAt: user.createdAt.toISOString(),
    unreadNotificationCount: user.unreadNotificationCount,
  };
}

export type PublicUserRow = Pick<
  User,
  'id' | 'displayName' | 'avatarUrl' | 'studentNoVerified' | 'enrollYear' | 'createdAt'
>;

/** 公开视角：不含任何联系方式、学号、状态字段 */
export function toUserPublic(
  user: PublicUserRow,
  opts: { publicCatCount?: number } = {},
): UserPublic {
  return {
    id: user.id,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    studentNoVerified: user.studentNoVerified,
    enrollYear: user.enrollYear,
    createdAt: user.createdAt.toISOString(),
    ...(opts.publicCatCount !== undefined ? { publicCatCount: opts.publicCatCount } : {}),
  };
}
