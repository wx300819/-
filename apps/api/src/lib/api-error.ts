import { defaultMessageOf, type ErrorCode } from '@catmap/shared';

/**
 * 业务错误。所有"可预期的失败"都用它抛，由全局错误中间件转成统一响应包，
 * 这样 controller 里只写正常路径，不写 res.status(...).json(...) 的失败分支。
 */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly fields?: Record<string, string>;
  readonly details?: unknown;

  constructor(code: ErrorCode, message?: string, fields?: Record<string, string>, details?: unknown) {
    super(message ?? defaultMessageOf(code));
    this.name = 'ApiError';
    this.code = code;
    this.fields = fields;
    this.details = details;
  }

  static badRequest(message: string, fields?: Record<string, string>) {
    return new ApiError('VALIDATION_FAILED', message, fields);
  }

  static unauthorized(message?: string) {
    return new ApiError('UNAUTHORIZED', message);
  }

  static forbidden(message?: string) {
    return new ApiError('FORBIDDEN', message);
  }

  static notFound(message?: string) {
    return new ApiError('NOT_FOUND', message);
  }

  static conflict(message?: string) {
    return new ApiError('CONFLICT', message);
  }

  static internal(message?: string) {
    return new ApiError('INTERNAL_ERROR', message);
  }
}
