import { createHash } from 'node:crypto';
import type { MediaPurpose } from '@prisma/client';
import type { UploadedMedia } from '@catmap/shared';
import { prisma } from '../../lib/prisma';
import { ApiError } from '../../lib/api-error';
import { ACCEPTED_IMAGE_TYPES, processImage } from '../../lib/image';
import { buildMediaKeys, deleteObjects, publicUrlOf, putObject } from '../../lib/storage';
import { toMediaDto } from '../../serializers/cat';

/**
 * 图片上传。
 *
 * 一次请求一张图：多图上传由前端循环并发 2~3 张。做成单图接口的好处是
 * 失败重试粒度小（一张失败不用重传九张），请求体也小（手机弱网友好）。
 */
export interface UploadInput {
  userId: string;
  buffer: Buffer;
  mimetype: string;
  originalSize: number;
  purpose: MediaPurpose;
}

export async function uploadImage(input: UploadInput): Promise<UploadedMedia> {
  if (!ACCEPTED_IMAGE_TYPES.has(input.mimetype)) {
    throw new ApiError(
      'UNSUPPORTED_MEDIA_TYPE',
      '只支持 jpg / png / webp / heic 图片',
    );
  }

  const processed = await processImage(input.buffer);
  const keys = buildMediaKeys();

  // 先传原尺寸，再传缩略图；缩略图失败要回滚已传的对象，避免留下孤儿文件
  await putObject(keys.full, processed.full, 'image/webp');
  try {
    await putObject(keys.thumb, processed.thumb, 'image/webp');
  } catch (err) {
    await deleteObjects([keys.full]);
    throw err;
  }

  const sha256 = createHash('sha256').update(processed.full).digest('hex');

  try {
    const media = await prisma.media.create({
      data: {
        ownerId: input.userId,
        purpose: input.purpose,
        status: 'READY',
        storageKey: keys.full,
        url: publicUrlOf(keys.full),
        thumbUrl: publicUrlOf(keys.thumb),
        width: processed.width,
        height: processed.height,
        sizeBytes: processed.fullBytes,
        mimeType: 'image/webp',
        sha256,
      },
    });

    return {
      media: toMediaDto(media),
      originalSizeBytes: input.originalSize,
      compressedSizeBytes: processed.fullBytes,
    };
  } catch (err) {
    // 数据库写入失败：把刚上传的两个对象删掉，别在 bucket 里堆垃圾
    await deleteObjects([keys.full, keys.thumb]);
    throw err;
  }
}

/**
 * 校验一组 mediaId 都属于当前用户且可用。
 *
 * 这是防「引用别人照片」的关键：不校验的话，任何人拿到别人图片的 mediaId
 * 就能把它挂到自己的观测上（图片会跟着别人的档案被展示/删除）。
 */
export async function assertMediaOwnedBy(userId: string, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  const unique = [...new Set(ids)];
  if (unique.length !== ids.length) {
    throw new ApiError('VALIDATION_FAILED', '同一张照片不能重复选择');
  }

  const rows = await prisma.media.findMany({
    where: { id: { in: unique }, ownerId: userId, status: 'READY' },
    select: { id: true },
  });
  const found = new Set(rows.map((r) => r.id));
  const missing = unique.filter((id) => !found.has(id));
  if (missing.length > 0) {
    throw new ApiError(
      'FORBIDDEN',
      '有照片不属于你或已失效，请重新上传后再提交',
    );
  }
}
