import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import pinoHttp from 'pino-http';
import { env } from './env';
import { logger } from './lib/logger';
import { requestId } from './middleware/request-id';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { apiRouter } from './routes';

/**
 * 组装 Express 应用。
 * 拆成工厂函数是为了测试里能 `createApp()` 直接起一个不监听端口的实例。
 */
export function createApp(): Express {
  const app = express();

  app.set('trust proxy', env.TRUST_PROXY);
  app.disable('x-powered-by');

  // 请求 id 必须最先，后面的日志与错误包都依赖它
  app.use(requestId);

  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as express.Request).requestId,
      customLogLevel: (_req, res, err) => {
        if (err || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
      customSuccessMessage: (req, res) => `${req.method} ${req.url} ${res.statusCode}`,
      // 健康检查太吵，降级到 debug
      autoLogging: {
        ignore: (req) => (req.url ?? '').includes('/health'),
      },
    }),
  );

  // 安全响应头。crossOriginResourcePolicy 放宽是为了将来 OSS 图片跨域加载
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false, // 前端是独立 SPA，CSP 在 Web 层的 CDN 配
    }),
  );

  const allowAll = env.corsOrigins.length === 0;
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true); // 同源/服务端调用
        if (allowAll || env.corsOrigins.includes(origin)) return callback(null, true);
        return callback(new Error(`CORS 未允许的来源：${origin}`));
      },
      credentials: true,
      exposedHeaders: ['x-request-id'],
    }),
  );

  app.use(compression());
  // 图片走独立上传接口（R4），JSON 请求体 1MB 足够
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  app.use('/api/v1', apiRouter);

  // 根路径给个说明，方便运维 curl 检查
  app.get('/', (_req, res) => {
    res.json({
      name: 'csu-cat-map-api',
      version: '0.2.0',
      docs: '/api/v1/health',
    });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
