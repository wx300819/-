import pino from 'pino';
import { env } from '../env';

/** 全进程唯一的 logger；开发期用 pretty 输出，生产用 JSON 方便采集 */
export const logger = pino({
  level: env.LOG_LEVEL,
  transport: env.isProd
    ? undefined
    : {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname' },
      },
  redact: {
    // 日志里绝不能出现密码、token、cookie
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'password',
      'passwordHash',
      'newPassword',
      'oldPassword',
      'refreshToken',
      'accessToken',
      'token',
      'res.headers["set-cookie"]',
    ],
    censor: '[REDACTED]',
  },
});
