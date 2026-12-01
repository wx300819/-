import { describe, expect, it } from 'vitest';
import { countsById, maskIdentifier, ratio, windowStart } from '../src/lib/stats';

describe('ratio', () => {
  it('保留三位小数', () => {
    expect(ratio(2, 3)).toBe(0.667);
    expect(ratio(1, 4)).toBe(0.25);
  });

  it('分母为 0 时返回 0 而不是 NaN/Infinity', () => {
    // 新校区一只猫都没有时，看板不能显示 NaN%
    expect(ratio(0, 0)).toBe(0);
    expect(ratio(5, 0)).toBe(0);
  });
});

describe('windowStart', () => {
  it('往前推 days 天', () => {
    const now = new Date('2026-03-10T00:00:00.000Z');
    expect(windowStart(30, now).toISOString()).toBe('2026-02-08T00:00:00.000Z');
    expect(windowStart(1, now).toISOString()).toBe('2026-03-09T00:00:00.000Z');
  });
});

describe('maskIdentifier', () => {
  it('邮箱只留首字母和域名', () => {
    expect(maskIdentifier('zhangsan@csu.edu.cn')).toBe('z***@csu.edu.cn');
  });

  it('手机号留前 3 后 4', () => {
    expect(maskIdentifier('13800138000')).toBe('138****8000');
    expect(maskIdentifier('+86 138-0013-8000')).toBe('138****8000');
  });

  it('短标识不泄露长度', () => {
    expect(maskIdentifier('ab')).toBe('**');
    expect(maskIdentifier('student01')).toBe('s***1');
  });
});

describe('countsById', () => {
  it('把 groupBy 结果摊平成字典', () => {
    const map = countsById([
      { id: 'u1', _count: { _all: 3 } },
      { id: 'u2', _count: { _all: 0 } },
    ]);
    expect(map).toEqual({ u1: 3, u2: 0 });
  });
});
