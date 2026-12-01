import { z } from 'zod';
import { enumValues, LOCATION_PRIVACIES } from '../enums';
import { displayNameSchema, enrollYearSchema, passwordSchema, studentNoSchema } from './auth';
import { uuidSchema } from './common';

export const updateProfileSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    avatarMediaId: uuidSchema.nullable().optional(),
    enrollYear: enrollYearSchema,
    defaultLocationPrivacy: z
      .enum(enumValues(LOCATION_PRIVACIES), {
        errorMap: () => ({ message: '无效的位置隐私选项' }),
      })
      .optional(),
  })
  .refine(
    (v) =>
      v.displayName !== undefined ||
      v.avatarMediaId !== undefined ||
      v.enrollYear !== undefined ||
      v.defaultLocationPrivacy !== undefined,
    { message: '没有需要更新的字段' },
  );

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const changePasswordSchema = z
  .object({
    oldPassword: z.string({ required_error: '请输入当前密码' }).min(1, '请输入当前密码').max(200),
    newPassword: passwordSchema,
  })
  .refine((v) => v.oldPassword !== v.newPassword, {
    message: '新密码不能与当前密码相同',
    path: ['newPassword'],
  });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/** 提交学号认证：先落库，由管理员人工核验后才打徽章 */
export const submitStudentNoSchema = z.object({
  // 注册时学号是选填的，但"提交认证"必须给出学号，所以这里 unwrap 掉 optional
  studentNo: studentNoSchema.unwrap(),
  enrollYear: enrollYearSchema,
});

export type SubmitStudentNoInput = z.infer<typeof submitStudentNoSchema>;

export const adminUpdateUserSchema = z.object({
  role: z.enum(['USER', 'ADMIN']).optional(),
  status: z.enum(['ACTIVE', 'BANNED']).optional(),
  banReason: z.string().trim().max(200).nullable().optional(),
  bannedUntil: z.string().datetime().nullable().optional(),
  studentNoVerified: z.boolean().optional(),
});

export type AdminUpdateUserInput = z.infer<typeof adminUpdateUserSchema>;
