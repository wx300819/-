import type { Role } from '@catmap/shared';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** 请求 id：日志、响应包、前端报错截图三处可对齐 */
      requestId: string;
      /** 已认证用户（requireAuth/optionalAuth 填充） */
      auth?: {
        userId: string;
        role: Role;
      };
    }
  }
}

export {};
