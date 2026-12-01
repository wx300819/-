import { randomUUID } from 'node:crypto';
import { DeleteObjectsCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { env, isStorageConfigured } from '../env';
import { ApiError } from './api-error';

/**
 * 对象存储（S3 协议）。
 *
 * 开发用 MinIO，生产换成阿里云 OSS / 腾讯云 COS 的 S3 兼容端点，代码不用改。
 * 为什么不直接前端直传：
 * 1. 必须在服务端重新编码（去 EXIF、转 webp、分档），直传就绕过了这道关；
 * 2. 浏览器里放 AccessKey 等于把整个 bucket 交出去。
 */
let client: S3Client | null = null;

function storage(): S3Client {
  if (!isStorageConfigured) {
    throw new ApiError(
      'SERVICE_UNAVAILABLE',
      '图片存储未配置：请在 apps/api/.env 填写 S3_ENDPOINT / S3_ACCESS_KEY / S3_SECRET_KEY / S3_PUBLIC_BASE_URL（本地可直接用 docker compose 里的 MinIO）',
    );
  }
  if (!client) {
    client = new S3Client({
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT,
      // MinIO 必须 path-style；OSS/COS 视配置而定
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY!,
        secretAccessKey: env.S3_SECRET_KEY!,
      },
    });
  }
  return client;
}

export async function putObject(key: string, body: Buffer, contentType: string): Promise<void> {
  try {
    await storage().send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: key,
        Body: body,
        ContentType: contentType,
        // 图片内容永不变（键里带随机 uuid），可以放心长缓存
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
  } catch (err) {
    // 把 SDK 的原始错误翻译成用户能理解的一句话，同时保留原因便于排查
    const reason = err instanceof Error ? err.message : String(err);
    throw new ApiError(
      'SERVICE_UNAVAILABLE',
      `图片存储不可用（请确认 MinIO/OSS 已启动且 S3_* 配置正确）：${reason}`,
    );
  }
}

/** 删除一组对象；失败只记日志不抛错（删图失败不该阻塞业务操作） */
export async function deleteObjects(keys: string[]): Promise<void> {
  if (keys.length === 0 || !isStorageConfigured) return;
  try {
    await storage().send(
      new DeleteObjectsCommand({
        Bucket: env.S3_BUCKET,
        Delete: { Objects: keys.map((Key) => ({ Key })) },
      }),
    );
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[storage] 删除对象失败：', err instanceof Error ? err.message : err);
  }
}

/** 拼出浏览器可直接访问的 URL（bucket 已配置为公共读） */
export function publicUrlOf(key: string): string {
  const base = (env.S3_PUBLIC_BASE_URL ?? '').replace(/\/+$/, '');
  return `${base}/${key}`;
}

/** 生成图片对象键：media/2026/11/<uuid>-full.webp，按年月分目录便于运维清理 */
export function buildMediaKeys(now = new Date()): { full: string; thumb: string } {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const id = randomId();
  return {
    full: `media/${yyyy}/${mm}/${id}-full.webp`,
    thumb: `media/${yyyy}/${mm}/${id}-thumb.webp`,
  };
}

/** 不用 uuid 包：Node 自带 randomUUID 就够了 */
function randomId(): string {
  return randomUUID();
}
