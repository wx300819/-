import { WebApiError } from '@/api/http';

/** zod 的 issues 结构（web 端不直接依赖 zod，避免为一个类型引入运行时依赖） */
interface IssueLike {
  path: (string | number)[];
  message: string;
}

/**
 * 把各种错误统一成"字段 -> 错误文案"，交给表单高亮。
 * 客户端 zod 校验与后端返回的 fields 走同一条路径，UI 只有一套。
 */
export function toFieldErrors(err: unknown): Record<string, string> {
  if (err instanceof WebApiError) {
    return err.fields ?? { _: err.message };
  }

  const issues = (err as { issues?: IssueLike[] } | null)?.issues;
  if (Array.isArray(issues)) {
    const fields: Record<string, string> = {};
    for (const issue of issues) {
      const key = issue.path.length ? issue.path.join('.') : '_';
      if (!fields[key]) fields[key] = issue.message;
    }
    return fields;
  }

  if (err instanceof Error) return { _: err.message };
  return { _: '操作失败，请稍后重试' };
}

/** 取第一条错误，用于 toast */
export function firstError(fields: Record<string, string>): string {
  return Object.values(fields)[0] ?? '操作失败，请稍后重试';
}
