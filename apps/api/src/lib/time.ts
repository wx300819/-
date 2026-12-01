/**
 * 时间相关的口径。
 *
 * 服务器可能跑在 UTC（Docker 默认），但"今天"对用户来说永远是长沙的今天。
 * 所有「每日一次」的判断都必须经过这里，否则凌晨 0~8 点会出现
 * 「昨天还能打卡，今天说已打过」这种偏移。
 */

const SHANGHAI_OFFSET_MIN = 8 * 60;

/**
 * 返回长沙当天日期，用「UTC 零点 + 日期部分」表示。
 *
 * Prisma 的 `@db.Date` 列只存年月日，用 UTC 零点构造可以避免时区再被
 * 转换一次（如果传本地时间，写入时可能因为时区换算退到前一天）。
 */
export function shanghaiToday(now: Date = new Date()): Date {
  const shifted = new Date(now.getTime() + SHANGHAI_OFFSET_MIN * 60_000);
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()),
  );
}

/** 服务器时间对应的长沙自然日字符串（用于日志与调试） */
export function shanghaiDayKey(now: Date = new Date()): string {
  return shanghaiToday(now).toISOString().slice(0, 10);
}
