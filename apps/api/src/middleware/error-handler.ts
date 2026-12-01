import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { MulterError } from 'multer';
import { ZodError } from 'zod';
import type { ApiFailure } from '@catmap/shared';
import { statusOf } from '@catmap/shared';
import { ApiError } from '../lib/api-error';
import { logger } from '../lib/logger';
import { zodIssuesToFields } from '../lib/validate';
import { env } from '../env';

/** 统一失败响应包 */
function failure(req: Request, code: ApiFailure['error']['code'], message: string, fields?: Record<string, string>): ApiFailure {
  return {
    ok: false,
    error: { code, message, ...(fields ? { fields } : {}) },
    requestId: req.requestId ?? 'unknown',
  };
}

/** 404：未匹配任何路由 */
export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json(failure(req, 'NOT_FOUND', `接口不存在：${req.method} ${req.path}`));
}

/**
 * 全局错误处理：所有异常在这里收敛成统一响应包。
 * 顺序很重要：先识别"已知类型"，最后的兜底永远不把堆栈吐给客户端。
 */
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  // 1) 业务错误
  if (err instanceof ApiError) {
    res
      .status(statusOf(err.code))
      .json(failure(req, err.code, err.message, err.fields));
    return;
  }

  // 2) 请求体校验失败
  if (err instanceof ZodError) {
    const fields = zodIssuesToFields(err);
    res
      .status(400)
      .json(failure(req, 'VALIDATION_FAILED', Object.values(fields)[0] ?? '提交的内容有误', fields));
    return;
  }

  // 3) Prisma 已知错误
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const target = Array.isArray(err.meta?.target) ? (err.meta?.target as string[]).join(',') : '';
      const isIdentifier = target.includes('identifier') || target.includes('email') || target.includes('phone');
      const code = isIdentifier ? 'IDENTIFIER_TAKEN' : 'CONFLICT';
      res.status(statusOf(code)).json(failure(req, code, isIdentifier ? '该手机号或邮箱已被注册' : '记录已存在'));
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json(failure(req, 'NOT_FOUND', '内容不存在或已被删除'));
      return;
    }
    if (err.code === 'P2003') {
      res.status(409).json(failure(req, 'CONFLICT', '关联数据不存在或仍被引用'));
      return;
    }
  }

  // 4) JSON 解析失败（body-parser）
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json(failure(req, 'VALIDATION_FAILED', '请求体不是合法的 JSON'));
    return;
  }

  // 5) 上传错误（multer）：文件过大要给 413，否则前端只知道"失败了"
  if (err instanceof MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res
        .status(413)
        .json(failure(req, 'PAYLOAD_TOO_LARGE', `单张图片不能超过 ${env.UPLOAD_MAX_IMAGE_MB}MB`));
      return;
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      res.status(400).json(failure(req, 'VALIDATION_FAILED', '一次只能上传一张图片（字段名应为 file）'));
      return;
    }
    res.status(400).json(failure(req, 'VALIDATION_FAILED', `上传失败：${err.message}`));
    return;
  }

  // 6) 兜底
  logger.error(
    { err, requestId: req.requestId, method: req.method, path: req.originalUrl },
    '未捕获的异常',
  );
  res
    .status(500)
    .json(
      failure(
        req,
        'INTERNAL_ERROR',
        env.isProd ? '服务器开小差了，请稍后重试' : `内部错误：${(err as Error)?.message ?? String(err)}`,
      ),
    );
}
