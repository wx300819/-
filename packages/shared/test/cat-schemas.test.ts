import { describe, expect, it } from 'vitest';
import { catListQuerySchema, catMapQuerySchema } from '../src/schemas/cat';

describe('catMapQuerySchema', () => {
  it('空查询合法（首次加载还没拿到视野）', () => {
    expect(catMapQuerySchema.safeParse({}).success).toBe(true);
  });

  it('逗号分隔的状态能拆成数组', () => {
    const parsed = catMapQuerySchema.parse({ status: 'NORMAL,MISSING' });
    expect(parsed.status).toEqual(['NORMAL', 'MISSING']);
  });

  it('重复参数形式也接受（?status=NORMAL&status=MISSING）', () => {
    const parsed = catMapQuerySchema.parse({ status: ['NORMAL', 'MISSING'] });
    expect(parsed.status).toEqual(['NORMAL', 'MISSING']);
  });

  it('非法状态直接拒绝', () => {
    expect(catMapQuerySchema.safeParse({ status: 'SLEEPING' }).success).toBe(false);
  });

  it('bbox 边界顺序颠倒要报错', () => {
    const r = catMapQuerySchema.safeParse({ bbox: { minLat: 29, maxLat: 28 } });
    expect(r.success).toBe(false);
  });

  it('lat / lng 必须成对出现', () => {
    expect(catMapQuerySchema.safeParse({ lat: 28.1 }).success).toBe(false);
    expect(catMapQuerySchema.safeParse({ lat: 28.1, lng: 112.9 }).success).toBe(true);
  });

  it('校区按业务码过滤，非法码拒绝', () => {
    expect(catMapQuerySchema.parse({ campusCode: 'MAIN' }).campusCode).toBe('MAIN');
    expect(catMapQuerySchema.safeParse({ campusCode: 'MAIN_CAMPUS' }).success).toBe(false);
  });
});

describe('catListQuerySchema', () => {
  it('默认按最新排序、每页 20', () => {
    const parsed = catListQuerySchema.parse({});
    expect(parsed.sort).toBe('latest');
    expect(parsed.page).toBe(1);
    expect(parsed.pageSize).toBe(20);
  });

  it('按距离排序但没给坐标要报错', () => {
    const r = catListQuerySchema.safeParse({ sort: 'distance' });
    expect(r.success).toBe(false);
  });

  it('按距离排序 + 坐标则通过', () => {
    const r = catListQuerySchema.safeParse({ sort: 'distance', lat: 28.1, lng: 112.9 });
    expect(r.success).toBe(true);
  });

  it('每页超过上限（50）被拒绝', () => {
    expect(catListQuerySchema.safeParse({ pageSize: 999 }).success).toBe(false);
  });
});
