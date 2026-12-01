/**
 * 后台统计用的小工具。
 *
 * 这些函数刻意做成纯函数（不碰数据库），因为「绝育率」这种口径
 * 一旦算错，看板上的数字会长期骗人，必须能被单测直接钉住。
 */

/** 比率，保留 3 位小数（0.667 而不是 66.66%），除零返回 0 */
export function ratio(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 1000) / 1000;
}

/** 统计窗口起点：now 往前 days 天 */
export function windowStart(days: number, now: Date = new Date()): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

/**
 * 登录标识脱敏（仅管理员后台可见）。
 *
 * 管理员需要能区分"这是哪个人"，但不需要看到完整邮箱/手机号 ——
 * 后者一旦被截图外传就是实打实的隐私泄露。
 */
export function maskIdentifier(identifier: string): string {
  const at = identifier.indexOf('@');
  if (at > 0) {
    const local = identifier.slice(0, at);
    const domain = identifier.slice(at);
    return `${local.slice(0, 1)}***${domain}`;
  }
  // 老数据里可能残留 +86 前缀（注册时会被 normalizeIdentifier 去掉，
  // 但管理员手动导入或早期记录不一定），13 位且以 86 开头时先剥掉国家码，
  // 否则脱敏结果会变成「861****8000」这种看不出是哪个号的乱码。
  const rawDigits = identifier.replace(/\D/g, '');
  const digits = rawDigits.length === 13 && rawDigits.startsWith('86') ? rawDigits.slice(2) : rawDigits;
  if (digits.length >= 7) {
    return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
  }
  if (identifier.length <= 2) return '*'.repeat(identifier.length);
  return `${identifier.slice(0, 1)}***${identifier.slice(-1)}`;
}

/** 把 groupBy 的结果转成 id → count 的字典 */
export function countsById(
  rows: Array<{ id: string; _count: { _all: number } }>,
): Record<string, number> {
  const map: Record<string, number> = {};
  for (const row of rows) map[row.id] = row._count._all;
  return map;
}
