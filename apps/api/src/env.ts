import 'dotenv/config';
import { z } from 'zod';

/**
 * 环境变量校验：进程启动时一次性校验，缺什么、格式错什么，立刻报错退出，
 * 而不是等到第一个请求打进来才发现 JWT 密钥没配。
 */
const boolFromEnv = z
  .string()
  .optional()
  .transform((v) => v === 'true' || v === '1');

const emptyAsUndefined = (schema: z.ZodTypeAny) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), schema);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  /** 反向代理层数，影响 req.ip（限流与审计依赖它） */
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),

  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL 未配置，请复制 apps/api/.env.example 为 .env 并填写'),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET 至少 32 位随机字符'),
  /** access token 有效期（秒），默认 15 分钟 */
  JWT_ACCESS_TTL_SEC: z.coerce.number().int().min(60).max(24 * 3600).default(15 * 60),
  /** refresh token 有效期（天），默认 30 天 */
  REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),

  /** bcrypt 代价因子：开发 10，生产 12；越高越安全也越慢 */
  BCRYPT_ROUNDS: z.coerce.number().int().min(8).max(15).default(10),

  /** 允许的前端来源，逗号分隔；留空表示开发期放开 */
  CORS_ORIGINS: z.string().optional().default(''),
  /** 生成分享链接用的站点根地址 */
  APP_BASE_URL: z.string().url().default('http://localhost:5173'),

  /** 审核开关：默认全部人工审核（false） */
  AUTO_APPROVE_CAT: boolFromEnv,
  AUTO_APPROVE_SIGHTING: boolFromEnv,
  AUTO_APPROVE_CHECKIN: z
    .string()
    .optional()
    .transform((v) => v !== 'false'), // 打卡默认自动过审

  /** 是否强制登录后才能浏览地图（需求：访客可只读浏览，默认 false） */
  REQUIRE_LOGIN_TO_VIEW: boolFromEnv,

  /** 位置模糊半径上限（米），40~100 */
  FUZZY_RADIUS_M: z.coerce.number().int().min(40).max(100).default(100),

  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // ------------------------------------------------------------ 对象存储
  // 开发环境用 MinIO（S3 兼容），生产换成阿里云 OSS / 腾讯云 COS 的 S3 端点。
  // 这几个都是可选的：没配也不影响启动，只是上传接口会明确报「存储未配置」。
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('catmap'),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  /** MinIO 需要 path-style（http://host/bucket/key）；OSS/COS 用 virtual-host 则设 false */
  S3_FORCE_PATH_STYLE: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  /** 图片公开访问前缀，例如 http://127.0.0.1:9000/catmap 或 https://xxx.oss-cn-hangzhou.aliyuncs.com */
  S3_PUBLIC_BASE_URL: emptyAsUndefined(z.string().url().optional()),

  /** 位置模糊用的 HMAC 密钥；不配则退化为 JWT_ACCESS_SECRET（换密钥会让模糊点整体变化） */
  FUZZY_SECRET: emptyAsUndefined(z.string().min(16).optional()),
  /** 单张图片上限（MB） */
  UPLOAD_MAX_IMAGE_MB: z.coerce.number().int().min(1).max(20).default(8),

});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const detail = parsed.error.issues
    .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
    .join('\n');
  // 这里不能用 logger：logger 本身依赖 env
  console.error(`[env] 环境变量校验失败：\n${detail}\n请检查 apps/api/.env`);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  isProd: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
  corsOrigins: parsed.data.CORS_ORIGINS.split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  autoApprove: {
    cat: parsed.data.AUTO_APPROVE_CAT,
    sighting: parsed.data.AUTO_APPROVE_SIGHTING,
    checkin: parsed.data.AUTO_APPROVE_CHECKIN,
  },
};


/** 对象存储是否配置齐全（缺 key 时上传接口给出可操作的错误，而不是 500） */
export const isStorageConfigured = Boolean(
  env.S3_ENDPOINT && env.S3_ACCESS_KEY && env.S3_SECRET_KEY && env.S3_PUBLIC_BASE_URL,
);

/** 位置模糊的 HMAC 密钥：单独配更安全，没配就复用 JWT 密钥 */
export const fuzzySecret = env.FUZZY_SECRET ?? env.JWT_ACCESS_SECRET;

export type Env = typeof env;
