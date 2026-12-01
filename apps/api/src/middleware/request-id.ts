import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/** 给每个请求打上 requestId，并回写响应头，方便用户报错时截图对齐日志 */
export function requestId(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id');
  req.requestId = incoming && incoming.length <= 64 ? incoming : crypto.randomUUID();
  res.setHeader('x-request-id', req.requestId);
  next();
}
