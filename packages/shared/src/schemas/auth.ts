import { z } from 'zod';
import { LIMITS } from '../constants';
import { identifierSchema } from './common';

/** 昵称：1~32 字，禁止控制字符与尖括号（防止注入到海报 SVG 文案里） */
export const displayNameSchema = z
  .string({ required_error: '请输入昵称', invalid_type_error: '昵称必须是文本' })
  .trim()
  .min(LIMITS.displayNameMin, '请输入昵称')
  .max(LIMITS.displayNameMax, `昵称最多 ${LIMITS.displayNameMax} 个字`)
  .refine((v) => !/[\u0000-\u001f\u007f<>]/.test(v), '昵称包含不允许的字符');

/**
 * 密码：8~64 位，必须同时有字母和数字。
 * 不强求大小写/特殊符号 —— 校园场景下过严的规则只会让人写在便利贴上。
 */
export const passwordSchema = z
  .string({ required_error: '请输入密码', invalid_type_error: '密码必须是文本' })
  .min(LIMITS.passwordMin, `密码至少 ${LIMITS.passwordMin} 位`)
  .max(LIMITS.passwordMax, `密码最多 ${LIMITS.passwordMax} 位`)
  .refine((v) => /[A-Za-z]/.test(v), '密码需包含字母')
  .refine((v) => /\d/.test(v), '密码需包含数字');

/** 学号：可选，4~20 位字母数字；只用于认证标记，不对外展示 */
export const studentNoSchema = z
  .string()
  .trim()
  .min(4, '学号格式不正确')
  .max(20, '学号格式不正确')
  .regex(/^[0-9A-Za-z]+$/, '学号只能是数字或字母')
  .optional();

export const enrollYearSchema = z.coerce
  .number({ invalid_type_error: '入学年份必须是数字' })
  .int('入学年份必须是整数')
  .min(1990, '入学年份超出范围')
  .max(2100, '入学年份超出范围')
  .optional();

export const registerSchema = z.object({
  identifier: identifierSchema,
  password: passwordSchema,
  displayName: displayNameSchema.optional(),
  studentNo: studentNoSchema,
  enrollYear: enrollYearSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  identifier: identifierSchema,
  password: z.string({ required_error: '请输入密码' }).min(1, '请输入密码').max(200),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const refreshSchema = z.object({
  refreshToken: z.string({ required_error: '缺少 refreshToken' }).min(20, '无效的 refreshToken'),
});

export type RefreshInput = z.infer<typeof refreshSchema>;

export const logoutSchema = z.object({
  refreshToken: z.string().min(20).optional(),
});

export type LogoutInput = z.infer<typeof logoutSchema>;
