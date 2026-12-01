import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * 包装 async 路由处理器：throw 出去的 Promise rejection 交给 next()，
 * 否则 Express 4 不会捕获，进程直接 crash。
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    void Promise.resolve(fn(req, res, next)).catch(next);
  };
}
