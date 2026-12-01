/**
 * 测试环境变量。
 * src/env.ts 在模块加载时就校验环境变量并可能 process.exit(1)，
 * 所以必须先于任何被测模块设置好这些值。
 */
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:5432/test?schema=public';
process.env.JWT_ACCESS_SECRET = 'test-only-secret-please-do-not-use-in-production-32';
process.env.BCRYPT_ROUNDS = '8';
process.env.AUTO_APPROVE_CAT = 'false';
process.env.AUTO_APPROVE_SIGHTING = 'false';
process.env.AUTO_APPROVE_CHECKIN = 'true';
