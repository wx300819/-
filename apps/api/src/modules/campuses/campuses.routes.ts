import { Router } from 'express';
import { nearestCampusQuerySchema, type ApiSuccess, type CampusDto } from '@catmap/shared';
import { asyncHandler } from '../../lib/async-handler';
import { parseWith } from '../../lib/validate';
import { prisma } from '../../lib/prisma';
import { haversineMeters, toNumber } from '../../lib/geo';

export const campusesRouter = Router();

/** 六个校区（地图页的快捷切换按钮用它，前端不再写死任何坐标） */
campusesRouter.get(
  '/campuses',
  asyncHandler(async (req, res) => {
    const rows = await prisma.campus.findMany({ orderBy: { sortOrder: 'asc' } });
    const items: CampusDto[] = rows.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      shortName: c.shortName,
      district: c.district,
      centerLat: toNumber(c.centerLat),
      centerLng: toNumber(c.centerLng),
      defaultZoom: c.defaultZoom,
      sortOrder: c.sortOrder,
      isVerified: c.isVerified,
    }));
    const body: ApiSuccess<CampusDto[]> = { ok: true, data: items, requestId: req.requestId };
    res.json(body);
  }),
);

/**
 * GET /api/v1/campuses/nearest?lat&lng —— 用户定位离哪个校区最近
 *
 * 只有 6 行数据，直接在 Node 里算 haversine 比上 PostGIS 更省事，
 * 也避免为了一个 6 行的表去写 raw SQL。
 */
campusesRouter.get(
  '/campuses/nearest',
  asyncHandler(async (req, res) => {
    const { lat, lng } = parseWith(nearestCampusQuerySchema, req.query);
    const rows = await prisma.campus.findMany({ orderBy: { sortOrder: 'asc' } });
    if (rows.length === 0) {
      const body: ApiSuccess<null> = { ok: true, data: null, requestId: req.requestId };
      res.json(body);
      return;
    }

    const scored = rows
      .map((c) => ({
        campus: c,
        distanceM: haversineMeters({ lat, lng }, { lat: toNumber(c.centerLat), lng: toNumber(c.centerLng) }),
      }))
      .sort((a, b) => a.distanceM - b.distanceM);

    const best = scored[0];
    const body: ApiSuccess<{ campus: CampusDto; distanceM: number }> = {
      ok: true,
      data: {
        campus: {
          id: best.campus.id,
          code: best.campus.code,
          name: best.campus.name,
          shortName: best.campus.shortName,
          district: best.campus.district,
          centerLat: toNumber(best.campus.centerLat),
          centerLng: toNumber(best.campus.centerLng),
          defaultZoom: best.campus.defaultZoom,
          sortOrder: best.campus.sortOrder,
          isVerified: best.campus.isVerified,
        },
        distanceM: Math.round(best.distanceM),
      },
      requestId: req.requestId,
    };
    res.json(body);
  }),
);
