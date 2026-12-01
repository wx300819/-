import { describe, expect, it } from 'vitest';
import { maskStudentNo } from '../src/serializers/user';

/**
 * 这些断言是"隐私红线"的回归测试：
 * 一旦有人为了图方便把 email/phone/studentNo 加进 toUserPublic，
 * 这里会立刻红。
 */
import { toUserPublic, toUserSelf } from '../src/serializers/user';
import type { User } from '@prisma/client';

const now = new Date('2026-01-01T00:00:00.000Z');

const fullUser = {
  id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  identifier: 'student@csu.edu.cn',
  email: 'student@csu.edu.cn',
  phone: null,
  passwordHash: '$2a$10$abcdefghijklmnopqrstuv',
  displayName: '橘座',
  avatarUrl: null,
  role: 'USER',
  status: 'ACTIVE',
  studentNo: '8200200001',
  studentNoVerified: true,
  enrollYear: 2020,
  defaultLocationPrivacy: 'DEFAULT',
  banReason: null,
  bannedUntil: null,
  lastLoginAt: now,
  unreadNotificationCount: 3,
  deletedAt: null,
  createdAt: now,
  updatedAt: now,
} as unknown as User;

describe('用户序列化', () => {
  it('本人视角不含 passwordHash，学号为脱敏串', () => {
    const self = toUserSelf(fullUser);
    expect(JSON.stringify(self)).not.toContain(fullUser.passwordHash);
    expect(self.hasStudentNo).toBe(true);
    expect(self.studentNoMasked).toBe('82******01');
    expect(self.studentNoMasked).not.toBe(fullUser.studentNo);
  });

  it('公开视角绝不含邮箱/手机号/学号/状态', () => {
    const pub = toUserPublic(fullUser);
    const serialized = JSON.stringify(pub);
    expect(serialized).not.toContain('csu.edu.cn');
    expect(serialized).not.toContain('8200200001');
    expect(pub).not.toHaveProperty('email');
    expect(pub).not.toHaveProperty('phone');
    expect(pub).not.toHaveProperty('studentNo');
    expect(pub).not.toHaveProperty('studentNoMasked');
    expect(pub).not.toHaveProperty('status');
    expect(pub.studentNoVerified).toBe(true);
    expect(pub.enrollYear).toBe(2020);
  });

  it('学号脱敏对不同长度都安全', () => {
    expect(maskStudentNo(null)).toBeNull();
    expect(maskStudentNo('1234')).toBe('****');
    expect(maskStudentNo('123456')).toBe('12**56');
  });
});
