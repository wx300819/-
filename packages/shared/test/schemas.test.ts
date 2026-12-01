import { describe, expect, it } from 'vitest';
import {
  changePasswordSchema,
  displayNameSchema,
  identifierSchema,
  loginSchema,
  normalizeIdentifier,
  passwordSchema,
  registerSchema,
  updateProfileSchema,
} from '../src/schemas';

describe('登录标识归一化', () => {
  it('邮箱转小写', () => {
    expect(normalizeIdentifier('  Student@CSU.EDU.CN ')).toBe('student@csu.edu.cn');
  });
  it('手机号去空格横线与 +86', () => {
    expect(normalizeIdentifier('+86 138-0000-0000')).toBe('13800000000');
    expect(normalizeIdentifier('8613800000000')).toBe('13800000000');
  });
});

describe('identifierSchema', () => {
  it('接受合法手机号与邮箱', () => {
    expect(identifierSchema.safeParse('13800000000').success).toBe(true);
    expect(identifierSchema.safeParse('a.b-c@csu.edu.cn').success).toBe(true);
  });
  it('拒绝非法格式', () => {
    expect(identifierSchema.safeParse('12345').success).toBe(false);
    expect(identifierSchema.safeParse('1380000000').success).toBe(false);
    expect(identifierSchema.safeParse('foo@bar').success).toBe(false);
  });
});

describe('passwordSchema', () => {
  it('接受 8~64 位且含字母数字', () => {
    expect(passwordSchema.safeParse('abcd1234').success).toBe(true);
  });
  it('拒绝纯数字、纯字母、过短', () => {
    expect(passwordSchema.safeParse('12345678').success).toBe(false);
    expect(passwordSchema.safeParse('abcdefgh').success).toBe(false);
    expect(passwordSchema.safeParse('a1').success).toBe(false);
  });
});

describe('displayNameSchema', () => {
  it('trim 并按字数限制', () => {
    expect(displayNameSchema.parse('  橘座  ')).toBe('橘座');
    expect(displayNameSchema.safeParse('   ').success).toBe(false);
    expect(displayNameSchema.safeParse('猫'.repeat(33)).success).toBe(false);
  });
  it('拒绝尖括号与控制字符（防注入海报文案）', () => {
    expect(displayNameSchema.safeParse('<script>').success).toBe(false);
    expect(displayNameSchema.safeParse('猫\u0000猫').success).toBe(false);
  });
});

describe('registerSchema', () => {
  it('最简注册只需要标识 + 密码', () => {
    const r = registerSchema.safeParse({ identifier: '13800000000', password: 'abcd1234' });
    expect(r.success).toBe(true);
  });
  it('带学号与入学年份', () => {
    const r = registerSchema.safeParse({
      identifier: 'student@csu.edu.cn',
      password: 'abcd1234',
      displayName: '橘座',
      studentNo: '8200200001',
      enrollYear: '2020',
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.enrollYear).toBe(2020);
  });
  it('学号只能是字母数字', () => {
    const r = registerSchema.safeParse({ identifier: '13800000000', password: 'abcd1234', studentNo: '8200-2000' });
    expect(r.success).toBe(false);
  });
});

describe('loginSchema', () => {
  it('密码不做复杂度校验（否则改过的历史密码无法登录）', () => {
    expect(loginSchema.safeParse({ identifier: '13800000000', password: 'x' }).success).toBe(true);
  });
});

describe('updateProfileSchema', () => {
  it('空对象被拒绝', () => {
    expect(updateProfileSchema.safeParse({}).success).toBe(false);
  });
  it('只改昵称合法', () => {
    expect(updateProfileSchema.safeParse({ displayName: '新名字' }).success).toBe(true);
  });
  it('退出登录时把头像置空合法', () => {
    expect(updateProfileSchema.safeParse({ avatarMediaId: null }).success).toBe(true);
  });
});

describe('changePasswordSchema', () => {
  it('新旧相同被拒绝', () => {
    const r = changePasswordSchema.safeParse({ oldPassword: 'abcd1234', newPassword: 'abcd1234' });
    expect(r.success).toBe(false);
  });
});
