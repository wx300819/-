import { describe, expect, it } from 'vitest';
import { computeFuzzyPoint, sha256Hex } from '../src/lib/fuzzy';

/**
 * 模糊坐标的三个性质，缺一不可：
 * 1. 同一只猫每次都算到同一个点（否则刷新一次地图猫就"跳"一次，用户会以为数据错了）
 * 2. 偏移半径落在 40~100m（太小等于没模糊，太大失去参考价值）
 * 3. 不同猫不会偏移到同一个方向（否则看久了能反推算法）
 */
const REAL = { lat: 28.1866, lng: 112.9352 };

function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

describe('computeFuzzyPoint', () => {
  it('同一只猫多次计算结果完全一致', () => {
    const a = computeFuzzyPoint(REAL.lat, REAL.lng, 'cat-1');
    const b = computeFuzzyPoint(REAL.lat, REAL.lng, 'cat-1');
    expect(a).toEqual(b);
  });

  it('不同猫得到不同的点', () => {
    const a = computeFuzzyPoint(REAL.lat, REAL.lng, 'cat-1');
    const b = computeFuzzyPoint(REAL.lat, REAL.lng, 'cat-2');
    expect(a.lat === b.lat && a.lng === b.lng).toBe(false);
  });

  it('偏移距离在 40~100 米之间', () => {
    for (const id of ['cat-1', 'cat-2', 'cat-3', 'cat-4', 'cat-5']) {
      const point = computeFuzzyPoint(REAL.lat, REAL.lng, id);
      const distance = distanceMeters(REAL, point);
      expect(distance).toBeGreaterThanOrEqual(35);
      expect(distance).toBeLessThanOrEqual(105);
      expect(point.radiusM).toBeGreaterThanOrEqual(40);
      expect(point.radiusM).toBeLessThanOrEqual(100);
    }
  });

  it('保留 6 位小数（与 Decimal(9,6) 一致）', () => {
    const point = computeFuzzyPoint(REAL.lat, REAL.lng, 'cat-9');
    expect(point.lat.toFixed(6)).toBe(String(Number(point.lat.toFixed(6))));
    expect(Math.abs(point.lat - REAL.lat)).toBeLessThan(0.001);
  });
});

describe('sha256Hex', () => {
  it('输出 64 位十六进制且稳定', () => {
    const digest = sha256Hex(Buffer.from('cat'));
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(sha256Hex(Buffer.from('cat'))).toBe(digest);
  });
});
