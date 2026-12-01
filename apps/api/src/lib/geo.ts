import type { Prisma } from '@prisma/client';
import type { CatMapQuery } from '@catmap/shared';

/**
 * 两个 GCJ-02 坐标之间的球面距离（米）。
 *
 * 为什么可以拿 GCJ-02（做过非线性加密的坐标）直接套 haversine：
 * 加密是**局部保形**的平滑偏移，长沙范围内 1 公里尺度上的相对距离误差在 0.1% 量级，
 * 对"附近 200 米有哪些猫"这种需求完全够用；反过来，若为了算距离而混用 WGS-84，
 * 会引入 300~600 米级的系统偏移，那才是真灾难。
 */
export function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6371008.8; // WGS-84 平均地球半径
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 把数据库里的 Decimal(9,6)（Prisma 返回 Decimal 对象或字符串）转成 number */
export function toNumber(value: Prisma.Decimal | number | string): number {
  return typeof value === 'number' ? value : Number(value.toString());
}

/** 视野框 → Prisma 的经纬度范围条件；没给框就返回空对象（= 不限制） */
export function bboxWhere(bbox: CatMapQuery['bbox']): Prisma.CatWhereInput {
  if (!bbox) return {};
  const { minLat, maxLat, minLng, maxLng } = bbox;
  const lat =
    minLat !== undefined && maxLat !== undefined ? { gte: minLat, lte: maxLat } : undefined;
  const lng =
    minLng !== undefined && maxLng !== undefined ? { gte: minLng, lte: maxLng } : undefined;
  return {
    ...(lat ? { lat } : {}),
    ...(lng ? { lng } : {}),
  };
}
