import { describe, expect, it } from 'vitest';
import { haversineMeters, bboxWhere, toNumber } from '../src/lib/geo';

describe('haversineMeters', () => {
  it('同一点距离为 0', () => {
    expect(haversineMeters({ lat: 28.1866, lng: 112.9352 }, { lat: 28.1866, lng: 112.9352 })).toBe(0);
  });

  it('纬度差 0.001° ≈ 111 米', () => {
    const d = haversineMeters({ lat: 28.0, lng: 112.0 }, { lat: 28.001, lng: 112.0 });
    expect(d).toBeGreaterThan(105);
    expect(d).toBeLessThan(118);
  });

  it('长沙市区内两点距离与常识吻合（校本部 → 麓南约 1.5 公里）', () => {
    const d = haversineMeters({ lat: 28.1866, lng: 112.9352 }, { lat: 28.1738, lng: 112.9265 });
    expect(d).toBeGreaterThan(1000);
    expect(d).toBeLessThan(2500);
  });

  it('对调两端距离相同（对称性）', () => {
    const a = { lat: 28.19, lng: 112.93 };
    const b = { lat: 28.22, lng: 113.0 };
    expect(haversineMeters(a, b)).toBeCloseTo(haversineMeters(b, a), 6);
  });
});

describe('bboxWhere', () => {
  it('没有视野框时不加任何条件', () => {
    expect(bboxWhere(undefined)).toEqual({});
  });

  it('只有部分边界时不加该维度条件', () => {
    expect(bboxWhere({ minLat: 28 })).toEqual({});
  });

  it('四个边界齐全时生成 gte/lte 范围', () => {
    expect(bboxWhere({ minLat: 28, maxLat: 29, minLng: 112, maxLng: 113 })).toEqual({
      lat: { gte: 28, lte: 29 },
      lng: { gte: 112, lte: 113 },
    });
  });
});

describe('toNumber', () => {
  it('字符串与数字都能转', () => {
    expect(toNumber('28.1866')).toBeCloseTo(28.1866, 4);
    expect(toNumber(112.935)).toBe(112.935);
  });
});
