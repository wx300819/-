import type { SightingEditDto } from '@catmap/shared';
import { prisma } from '../../lib/prisma';
import { ApiError } from '../../lib/api-error';
import { toMediaDto, type Viewer } from '../../serializers/cat';

/**
 * 读取「我要编辑的那条观测」。
 *
 * 与时间线接口的区别：时间线按可见性规则过滤（访客只能看到已过审内容），
 * 而作者必须能读到自己的待审/被驳回记录，否则提交完就没法改了。
 */
export async function getSightingForEdit(viewer: Viewer, sightingId: string): Promise<SightingEditDto> {
  if (!viewer.userId) throw ApiError.unauthorized('请先登录');

  const sighting = await prisma.sighting.findFirst({
    where: { id: sightingId, deletedAt: null },
    include: {
      cat: { select: { id: true, name: true } },
      media: { orderBy: { sortOrder: 'asc' }, include: { media: true } },
    },
  });
  if (!sighting) throw ApiError.notFound('这条观测不存在或已被删除');

  if (viewer.role !== 'ADMIN' && sighting.userId !== viewer.userId) {
    throw ApiError.forbidden('只能查看自己提交的观测');
  }

  return {
    id: sighting.id,
    catId: sighting.catId,
    catName: sighting.cat?.name ?? null,
    sightedAt: sighting.sightedAt.toISOString(),
    note: sighting.note,
    lat: sighting.lat === null ? null : Number(sighting.lat),
    lng: sighting.lng === null ? null : Number(sighting.lng),
    photos: sighting.media.map((link) => toMediaDto(link.media)),
    reviewStatus: sighting.reviewStatus,
  };
}
