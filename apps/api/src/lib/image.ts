import sharp, { type Sharp } from 'sharp';
import { LIMITS } from '@catmap/shared';
import { ApiError } from './api-error';

/**
 * 服务端图片处理：统一转 webp、按长边分档、**彻底去掉 EXIF**。
 *
 * 为什么前端已经压缩过，服务端还要再压一次：
 * 前端压缩是体验优化（省流量），不是安全边界 —— 任何人都能直接调接口上传原图，
 * 而原图里的 EXIF 可能含拍摄地 GPS（等于泄露投喂点）、设备序列号、拍摄时间。
 * sharp 默认不写 metadata，所以重新编码后的图天然没有 EXIF。
 */

/** 接收的图片类型：HEIC 允许（iPhone 默认格式，sharp 在多数平台可解码） */
export const ACCEPTED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

/** 长边上限（与原图上限一致；前端压到 1600 是为了上传快，服务端再兜底一次） */
const FULL_MAX_EDGE = LIMITS.clientCompressMaxEdge;
/** 列表/地图用的缩略图长边 */
const THUMB_MAX_EDGE = 400;

export interface ProcessedImage {
  full: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
  fullBytes: number;
  thumbBytes: number;
}

export async function processImage(input: Buffer): Promise<ProcessedImage> {
  let base: Sharp;
  try {
    // rotate() 不带参数 = 按 EXIF 方向摆正；之后 metadata 已不再写回
    base = sharp(input, { limitInputPixels: 40_000_000 }).rotate();
    await base.metadata();
  } catch {
    throw new ApiError('UNSUPPORTED_MEDIA_TYPE', '无法识别这张图片，请换成 jpg/png/webp');
  }

  const full = await base
    .clone()
    .resize({ width: FULL_MAX_EDGE, height: FULL_MAX_EDGE, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: Math.round(LIMITS.clientCompressQuality * 100) })
    .toBuffer({ resolveWithObject: true });

  const thumb = await base
    .clone()
    .resize({ width: THUMB_MAX_EDGE, height: THUMB_MAX_EDGE, fit: 'inside', withoutEnlargement: true })
    // 缩略图只用于列表/地图标记，质量低一点省流量（手机上是几 KB 级）
    .webp({ quality: 70 })
    .toBuffer({ resolveWithObject: true });

  return {
    full: full.data,
    thumb: thumb.data,
    width: full.info.width,
    height: full.info.height,
    fullBytes: full.info.size,
    thumbBytes: thumb.info.size,
  };
}
