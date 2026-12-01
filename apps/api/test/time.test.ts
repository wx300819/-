import { describe, expect, it } from 'vitest';
import { shanghaiDayKey, shanghaiToday } from '../src/lib/time';

/**
 * 打卡日期是"按北京时间算的一天"。
 *
 * 这里最容易出错的地方：服务器可能在 UTC 时区跑，
 * 如果直接用 new Date() 取年月日，凌晨 0~8 点的打卡会被算到前一天。
 */
describe('shanghaiToday', () => {
  it('按北京时间取当天零点（UTC 表示）', () => {
    // 北京时间 2026-01-02 08:00:00 = UTC 2026-01-02 00:00:00
    const now = new Date('2026-01-02T00:00:00.000Z');
    expect(shanghaiToday(now).toISOString()).toBe('2026-01-02T00:00:00.000Z');
  });

  it('北京时间凌晨（UTC 前一天）算当天', () => {
    // 北京时间 2026-01-02 01:30 = UTC 2026-01-01 17:30
    const now = new Date('2026-01-01T17:30:00.000Z');
    expect(shanghaiToday(now).toISOString()).toBe('2026-01-02T00:00:00.000Z');
  });

  it('跨日边界：23:59:59 与 00:00:00 分属两天', () => {
    const beforeMidnight = new Date('2026-01-01T15:59:59.000Z'); // 北京 23:59:59
    const afterMidnight = new Date('2026-01-01T16:00:00.000Z'); // 北京次日 00:00:00
    expect(shanghaiToday(beforeMidnight).toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(shanghaiToday(afterMidnight).toISOString()).toBe('2026-01-02T00:00:00.000Z');
  });

  it('返回值总是 UTC 零点，方便塞进 @db.Date', () => {
    const value = shanghaiToday(new Date('2026-05-20T07:33:21.000Z'));
    expect(value.getUTCHours()).toBe(0);
    expect(value.getUTCMinutes()).toBe(0);
    expect(value.getUTCSeconds()).toBe(0);
    expect(value.getUTCMilliseconds()).toBe(0);
  });
});

describe('shanghaiDayKey', () => {
  it('格式是 YYYY-MM-DD，且与 shanghaiToday 同一天', () => {
    const now = new Date('2026-03-09T20:00:00.000Z'); // 北京 2026-03-10 04:00
    expect(shanghaiDayKey(now)).toBe('2026-03-10');
    expect(shanghaiDayKey(now)).toBe(shanghaiToday(now).toISOString().slice(0, 10));
  });
});
