import { z } from 'zod';
import { LIMITS } from '../constants';

export const uuidSchema = z.string().uuid('无效的 ID');

export const PHONE_RE = /^1[3-9]\d{9}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * 归一化登录标识：邮箱转小写，手机号去掉空格/横线/国际区号。
 * 后端入库与查询前都必须先过这里，否则同一人能用 `A@x.com` 和 `a@x.com` 注册两次。
 */
export function normalizeIdentifier(raw: string): string {
  const v = raw.trim();
  if (v.includes('@')) return v.toLowerCase();
  return v.replace(/[\s-]/g, '').replace(/^(\+?86)/, '');
}

export function isPhone(v: string): boolean {
  return PHONE_RE.test(v);
}

export function isEmail(v: string): boolean {
  return EMAIL_RE.test(v);
}

/** 手机号或邮箱 */
export const identifierSchema = z
  .string({ required_error: '请输入手机号或邮箱', invalid_type_error: '请输入手机号或邮箱' })
  .trim()
  .min(5, '请输入手机号或邮箱')
  .max(160, '手机号或邮箱过长')
  .refine((v) => {
    const n = normalizeIdentifier(v);
    return isPhone(n) || isEmail(n);
  }, '请输入有效的手机号或邮箱');

/** 纬度 */
export const latitudeSchema = z
  .number({ invalid_type_error: '纬度必须是数字' })
  .min(-90, '纬度超出范围')
  .max(90, '纬度超出范围');

/** 经度 */
export const longitudeSchema = z
  .number({ invalid_type_error: '经度必须是数字' })
  .min(-180, '经度超出范围')
  .max(180, '经度超出范围');

/** 分页参数（query 里全是字符串，用 coerce） */
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(LIMITS.pageSizeMax)
    .default(LIMITS.pageSizeDefault),
});

export type Pagination = z.infer<typeof paginationSchema>;

/** 逗号分隔的查询参数 → 字符串数组（`?status=NORMAL,MISSING`） */
export function splitCsv(value: unknown): string[] | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (Array.isArray(value)) {
    const flat = value.flatMap((v) => String(v).split(','));
    return flat.map((s) => s.trim()).filter(Boolean);
  }
  return String(value)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}
