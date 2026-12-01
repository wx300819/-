import http from 'node:http';
import { env } from './env';
import { logger } from './lib/logger';
import { assertDatabaseReachable, prisma } from './lib/prisma';
import { createApp } from './app';

async function main(): Promise<void> {
  await assertDatabaseReachable();

  const app = createApp();
  const server = http.createServer(app);

  server.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, env: env.NODE_ENV },
      `API 已启动：http://127.0.0.1:${env.PORT}/api/v1/health`,
    );
  });

  // 优雅退出：先停止接收新连接，再断开数据库
  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, '收到退出信号，开始优雅关闭');
    server.close(() => logger.info('HTTP server 已关闭'));
    try {
      await prisma.$disconnect();
      logger.info('数据库连接已释放');
    } catch (err) {
      logger.error({ err }, '释放数据库连接失败');
    }
    // 兜底：10 秒还没退干净就强制退出
    setTimeout(() => process.exit(1), 10_000).unref();
    setTimeout(() => process.exit(0), 200).unref();
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  process.on('unhandledRejection', (reason) => {
    logger.error({ reason }, '未处理的 Promise rejection');
  });
  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, '未捕获异常，进程退出');
    process.exit(1);
  });
}

void main().catch((err) => {
  logger.error({ err }, 'API 启动失败');
  process.exit(1);
});
