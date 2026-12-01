import { PrismaClient } from '@prisma/client';
import { env } from '../env';
import { logger } from './logger';

/**
 * 全局单例 PrismaClient。
 * 开发期 `tsx watch` 会反复重载模块，挂到 globalThis 上避免连接池越积越多。
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: env.isProd ? ['error', 'warn'] : ['error', 'warn'],
  });

if (!env.isProd) {
  globalForPrisma.prisma = prisma;
}

/** 启动时探活：数据库连不上要立刻失败，而不是等第一个请求 */
export async function assertDatabaseReachable(): Promise<void> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    logger.info('database 连接正常');
  } catch (err) {
    logger.error({ err }, 'database 连接失败，请检查 DATABASE_URL 与 Postgres 是否已启动');
    throw err;
  }
}
