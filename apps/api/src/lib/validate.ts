import type { ZodTypeAny, z } from 'zod';
import { ApiError } from './api-error';

/** 把 ZodError 的 issue 列表压成 { 字段路径: 第一条错误 }，前端直接高亮表单 */
export function zodIssuesToFields(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_';
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}

/**
 * 解析并返回类型安全的入参。
 * 校验失败抛 400 VALIDATION_FAILED，并带上逐字段错误。
 */
export function parseWith<S extends ZodTypeAny>(schema: S, input: unknown): z.infer<S> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const fields = zodIssuesToFields(result.error);
    const first = Object.values(fields)[0] ?? '提交的内容有误';
    throw ApiError.badRequest(first, fields);
  }
  return result.data;
}
