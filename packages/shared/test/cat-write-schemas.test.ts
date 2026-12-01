import { describe, expect, it } from 'vitest';
import {
  createCatSchema,
  createSightingSchema,
  updateCatSchema,
  updateSightingSchema,
} from '../src/schemas/cat';

/**
 * 上传/编辑表单的校验。
 *
 * 这些用例盯的是「服务端必须自己挡住」的东西：前端校验只是体验，
 * 直接拿 curl 打接口的人一样要过这些规则。
 */

const base = {
  campusCode: 'MAIN' as const,
  sightedAt: new Date('2026-11-01T12:00:00+08:00'),
  lat: 28.1866,
  lng: 112.9352,
};

describe('createCatSchema', () => {
  it('最小的合法提交：只要校区、时间、坐标', () => {
    const parsed = createCatSchema.safeParse(base);
    expect(parsed.success).toBe(true);
  });

  it('缺坐标不行（没有位置就没法上图）', () => {
    const { lat: _lat, lng: _lng, ...rest } = base;
    expect(createCatSchema.safeParse(rest).success).toBe(false);
  });

  it('观测时间不能是未来', () => {
    const future = new Date(Date.now() + 24 * 3600 * 1000);
    expect(createCatSchema.safeParse({ ...base, sightedAt: future }).success).toBe(false);
  });

  it('不能同时标记失踪与已离世', () => {
    const result = createCatSchema.safeParse({ ...base, isMissing: true, isDeceased: true });
    expect(result.success).toBe(false);
  });

  it('照片最多 9 张', () => {
    const mediaIds = Array.from({ length: 10 }, (_, i) => `00000000-0000-4000-8000-00000000000${i}`);
    expect(createCatSchema.safeParse({ ...base, mediaIds }).success).toBe(false);
  });

  it('照片 id 必须是 uuid（防止把 URL 当 id 塞进来）', () => {
    expect(createCatSchema.safeParse({ ...base, mediaIds: ['not-a-uuid'] }).success).toBe(false);
  });

  it('校区码必须是六个之一', () => {
    expect(createCatSchema.safeParse({ ...base, campusCode: 'XIANGYA' }).success).toBe(false);
  });

  it('简介超长直接拒绝', () => {
    expect(createCatSchema.safeParse({ ...base, description: '喵'.repeat(501) }).success).toBe(false);
  });
});

describe('createSightingSchema', () => {
  it('追加观测必须有坐标与时间', () => {
    expect(createSightingSchema.safeParse(base).success).toBe(true);
    const { lat: _lat, ...rest } = base;
    expect(createSightingSchema.safeParse(rest).success).toBe(false);
  });

  it('追加观测不需要档案字段（性别花色这些属于档案）', () => {
    const parsed = createSightingSchema.parse(base);
    expect('campusCode' in parsed).toBe(false);
  });
});

describe('updateCatSchema', () => {
  it('空对象没有意义，直接拒绝', () => {
    expect(updateCatSchema.safeParse({}).success).toBe(false);
  });

  it('只改一个字段是合法的', () => {
    expect(updateCatSchema.safeParse({ name: '橘子' }).success).toBe(true);
  });

  it('改坐标必须成对给', () => {
    expect(updateCatSchema.safeParse({ lat: 28.1 }).success).toBe(false);
    expect(updateCatSchema.safeParse({ lat: 28.1, lng: 112.9 }).success).toBe(true);
  });
});

describe('updateSightingSchema', () => {
  it('只改备注是合法的', () => {
    expect(updateSightingSchema.safeParse({ note: '今天瘦了一点' }).success).toBe(true);
  });

  it('备注可以为空字符串（用户清空备注）', () => {
    expect(updateSightingSchema.safeParse({ note: '' }).success).toBe(true);
  });

  it('空对象拒绝', () => {
    expect(updateSightingSchema.safeParse({}).success).toBe(false);
  });
});
