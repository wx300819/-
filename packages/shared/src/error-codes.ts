/**
 * 统一错误码表。
 *
 * 约定：
 *  - 后端抛出的错误一律带 `code`，前端按 code 做分支（而不是靠 message 字符串匹配）；
 *  - `message` 是给用户看的中文兜底文案，具体场景可以覆盖；
 *  - HTTP 状态码由 code 映射得出，保证同一类错误全站状态码一致。
 */
export const ERROR_CODES = {
  VALIDATION_FAILED: { status: 400, message: '提交的内容有误，请检查后重试' },
  UNAUTHORIZED: { status: 401, message: '请先登录' },
  TOKEN_EXPIRED: { status: 401, message: '登录已过期，请重新登录' },
  TOKEN_INVALID: { status: 401, message: '登录凭证无效，请重新登录' },
  REFRESH_TOKEN_INVALID: { status: 401, message: '登录状态已失效，请重新登录' },
  INVALID_CREDENTIALS: { status: 401, message: '账号或密码不正确' },
  FORBIDDEN: { status: 403, message: '没有权限执行该操作' },
  ACCOUNT_BANNED: { status: 403, message: '账号已被封禁' },
  ACCOUNT_DISABLED: { status: 403, message: '账号已注销' },
  NOT_FOUND: { status: 404, message: '内容不存在或已下架' },
  CONFLICT: { status: 409, message: '操作冲突，请刷新后重试' },
  IDENTIFIER_TAKEN: { status: 409, message: '该手机号或邮箱已被注册' },
  PASSWORD_MISMATCH: { status: 400, message: '当前密码不正确' },
  PAYLOAD_TOO_LARGE: { status: 413, message: '文件或请求体过大' },
  UNSUPPORTED_MEDIA_TYPE: { status: 415, message: '不支持的图片格式' },
  TOO_MANY_REQUESTS: { status: 429, message: '操作太频繁，请稍后再试' },
  INTERNAL_ERROR: { status: 500, message: '服务器开小差了，请稍后重试' },
  SERVICE_UNAVAILABLE: { status: 503, message: '服务暂时不可用' },
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

export function statusOf(code: ErrorCode): number {
  return ERROR_CODES[code].status;
}

export function defaultMessageOf(code: ErrorCode): string {
  return ERROR_CODES[code].message;
}

export function isErrorCode(value: string): value is ErrorCode {
  return Object.prototype.hasOwnProperty.call(ERROR_CODES, value);
}
