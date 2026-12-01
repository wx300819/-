import { randomInt } from 'node:crypto';
import type { ShortLinkCreatePayload, ShortLinkDto } from '@catmap/shared';
import { LIMITS } from '@catmap/shared';
import { env } from '../../env';
import { ApiError } from '../../lib/api-error';
import { prisma } from '../../lib/prisma';
import type { Viewer } from '../../serializers/cat';

/**
 * 短链。
 *
 * 用途有两个：微信里转发的可读性（长 bbox 参数太难贴），
 * 以及分享卡片背后的落地页统一成 `/s/xxxx`。
 *
 * 只允许站内路径（schema 里已经限制），否则这个公开接口会变成免费短链跳板。
 */

// 去掉 l / o / 0 / 1 这些看着像的字符，人工誊写短链时不至于抄错
export const SHORT_LINK_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

export function randomCode(length: number = LIMITS.shortCodeLength): string {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += SHORT_LINK_ALPHABET[randomInt(SHORT_LINK_ALPHABET.length)];
  }
  return code;
}

function toDto(row: { code: string; targetPath: string; visitCount: number }): ShortLinkDto {
  const base = env.APP_BASE_URL.replace(/\/+$/, '');
  return {
    code: row.code,
    targetPath: row.targetPath,
    url: `${base}/s/${row.code}`,
    visitCount: row.visitCount,
  };
}

/**
 * 生成短链。
 *
 * 同一个人 7 天内分享同一个路径时直接复用旧短链：
 * 每次分享都新建的话，数据库会因为"同一个猫被反复分享"迅速膨胀，
 * 而且用户在不同群看到的短链不一样，反而不好认。
 */
export async function createShortLink(
  viewer: Viewer,
  payload: ShortLinkCreatePayload,
): Promise<ShortLinkDto> {
  if (viewer.userId) {
    const recent = await prisma.shortLink.findFirst({
      where: {
        targetPath: payload.targetPath,
        createdById: viewer.userId,
        createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: { createdAt: 'desc' },
    });
    if (recent) return toDto(recent);
  }

  // 7 位 32 进制空间很大，但撞了要重试而不是 500
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const row = await prisma.shortLink.create({
        data: {
          code: randomCode(),
          targetPath: payload.targetPath,
          title: payload.title ?? null,
          createdById: viewer.userId,
        },
      });
      return toDto(row);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code !== 'P2002') throw error;
    }
  }

  throw ApiError.internal('生成短链失败，请稍后再试');
}

/** 解析短链：顺便累加访问次数 */
export async function resolveShortLink(code: string): Promise<{ targetPath: string }> {
  const row = await prisma.shortLink.findUnique({ where: { code } });
  if (!row) throw ApiError.notFound('链接不存在或已失效');
  if (row.expiresAt && row.expiresAt.getTime() < Date.now()) {
    throw ApiError.notFound('链接已过期');
  }

  await prisma.shortLink.update({ where: { id: row.id }, data: { visitCount: { increment: 1 } } });
  return { targetPath: row.targetPath };
}
