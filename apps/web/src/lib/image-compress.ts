import { LIMITS } from '@catmap/shared';

/**
 * 浏览器端图片压缩。
 *
 * 目标不是"把图压到最小"，而是让手机拍的 5MB 照片变成几百 KB，
 * 这样在校园网/流量下也能十几秒传完。服务端还会再压一次（并去 EXIF），
 * 所以这里只要保证「肉眼看着还行 + 传得快」就够了。
 *
 * 用 canvas 而不是第三方库：多一个依赖就多一份打包体积，而这里的需求
 * 只有「转成 webp、长边限制 1600」。canvas 的 toBlob 在 iOS Safari 14+
 * 已支持 image/webp。
 */

export interface CompressedImage {
  file: File;
  /** 本地预览用的 objectURL（组件销毁时要 revoke） */
  previewUrl: string;
  width: number;
  height: number;
  originalSize: number;
  compressedSize: number;
}

/** 只能压缩浏览器能解码的格式；HEIC 在多数浏览器上解不了，直接给出可读的报错 */
const DECODABLE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp']);

function loadBitmap(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D) => void }> {
  return new Promise((resolve, reject) => {
    if (!DECODABLE.has(file.type)) {
      reject(new Error('这种格式浏览器无法直接处理，请在相册里导出为 JPG 后再上传'));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth,
        height: img.naturalHeight,
        draw: (ctx) => {
          ctx.drawImage(img, 0, 0);
          URL.revokeObjectURL(url);
        },
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('这张图片无法读取，可能已损坏'));
    };
    img.src = url;
  });
}

export async function compressImage(file: File): Promise<CompressedImage> {
  if (file.size > LIMITS.maxImageMB * 1024 * 1024) {
    throw new Error(`图片不能超过 ${LIMITS.maxImageMB}MB`);
  }

  const bitmap = await loadBitmap(file);
  const maxEdge = LIMITS.clientCompressMaxEdge;
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('当前浏览器不支持图片压缩，请换一个浏览器');
  // 缩放时用高质量插值，避免出现毛边
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  bitmap.draw(ctx);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), 'image/webp', LIMITS.clientCompressQuality);
  });
  if (!blob) {
    throw new Error('图片压缩失败，请重试或换一张图');
  }

  const name = file.name.replace(/\.[^.]+$/, '') || 'photo';
  const compressed = new File([blob], `${name}.webp`, { type: 'image/webp' });

  return {
    file: compressed,
    previewUrl: URL.createObjectURL(compressed),
    width,
    height,
    originalSize: file.size,
    compressedSize: compressed.size,
  };
}

/** 人类可读的体积，用于「原图 4.2MB → 上传 320KB」这类提示 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}
