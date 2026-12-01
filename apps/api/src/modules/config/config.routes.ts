import { Router } from 'express';
import { LIMITS, type ApiSuccess, type ClientConfig } from '@catmap/shared';
import { env } from '../../env';
import { asyncHandler } from '../../lib/async-handler';

export const configRouter = Router();

/**
 * GET /api/v1/config —— 公开的运行期配置。
 *
 * 前端不要在代码里写死"最多 9 张图""自动过审吗"，这些是运维可调的，
 * 由后端下发；前端只读这里。
 */
configRouter.get(
  '/config',
  asyncHandler(async (req, res) => {
    const data: ClientConfig = {
      autoApprove: {
        cat: env.autoApprove.cat,
        sighting: env.autoApprove.sighting,
        checkin: env.autoApprove.checkin,
      },
      requireVerification: false,
      maxImages: LIMITS.maxImagesPerSighting,
      maxImageMB: LIMITS.maxImageMB,
      fuzzyRadiusM: env.FUZZY_RADIUS_M,
      appBaseUrl: env.APP_BASE_URL,
    };
    const body: ApiSuccess<ClientConfig> = { ok: true, data, requestId: req.requestId };
    res.json(body);
  }),
);
