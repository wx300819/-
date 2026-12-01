import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { enumValues } from '@catmap/shared';
import type { ApiSuccess, UploadedMedia } from '@catmap/shared';
import { asyncHandler } from '../../lib/async-handler';
import { parseWith } from '../../lib/validate';
import { ApiError } from '../../lib/api-error';
import { requireAuth } from '../../middleware/auth';
import { writeLimiter } from '../../middleware/rate-limit';
import { env } from '../../env';
import * as mediaService from './media.service';

/** 内存存储：图片马上要在服务端 re-encode，落临时盘再读一遍纯属浪费 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.UPLOAD_MAX_IMAGE_MB * 1024 * 1024,
    files: 1,
    // 字段数量限制到很紧，防 multipart 炸弹
    fields: 4,
  },
});

const MEDIA_PURPOSES = { AVATAR: 'AVATAR', CAT: 'CAT', SIGHTING: 'SIGHTING' } as const;

const uploadMetaSchema = z.object({
  /** 用途：观测照片 / 猫档案封面 / 头像（R5 用） */
  purpose: z.enum(enumValues(MEDIA_PURPOSES)).default('SIGHTING'),
});

export const mediaRouter = Router();

/**
 * POST /api/v1/media
 *
 * multipart/form-data，字段名 `file`。返回上传后的地址与 mediaId，
 * 提交观测时把这些 id 按顺序放进 mediaIds。
 */
mediaRouter.post(
  '/media',
  requireAuth,
  writeLimiter,
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) throw ApiError.badRequest('请选择要上传的图片（表单字段名应为 file）');

    const { purpose } = parseWith(uploadMetaSchema, req.body ?? {});

    const result = await mediaService.uploadImage({
      userId: req.auth!.userId,
      buffer: file.buffer,
      mimetype: file.mimetype,
      originalSize: file.size,
      purpose,
    });

    const body: ApiSuccess<UploadedMedia> = { ok: true, data: result, requestId: req.requestId };
    res.status(201).json(body);
  }),
);
