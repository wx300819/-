/**
 * 登录失败计数（防撞库）。
 *
 * 限流中间件按 IP 限流，但校园网出口 IP 共享严重（一个宿舍楼可能是同一个出口），
 * 单靠 IP 会误伤；这里再按"登录标识"计数，10 次失败后锁 15 分钟。
 *
 * 实现是进程内 Map —— 单实例够用；多副本部署时换成 Redis。
 */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;

interface Bucket {
  failures: number;
  firstAt: number;
  lockedUntil: number;
}

const buckets = new Map<string, Bucket>();

/** 定期清理过期桶，避免长期运行内存无限增长 */
const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [key, b] of buckets) {
    if (b.lockedUntil < now && now - b.firstAt > WINDOW_MS) buckets.delete(key);
  }
}, 5 * 60 * 1000);
sweeper.unref?.();

export interface LockState {
  locked: boolean;
  retryAfterSec: number;
}

export function checkLock(identifier: string): LockState {
  const b = buckets.get(identifier);
  if (!b) return { locked: false, retryAfterSec: 0 };
  const now = Date.now();
  if (b.lockedUntil > now) {
    return { locked: true, retryAfterSec: Math.ceil((b.lockedUntil - now) / 1000) };
  }
  return { locked: false, retryAfterSec: 0 };
}

export function recordFailure(identifier: string): void {
  const now = Date.now();
  const b = buckets.get(identifier);

  if (!b || now - b.firstAt > WINDOW_MS) {
    buckets.set(identifier, { failures: 1, firstAt: now, lockedUntil: 0 });
    return;
  }

  b.failures += 1;
  if (b.failures >= MAX_FAILURES) {
    b.lockedUntil = now + WINDOW_MS;
  }
}

export function recordSuccess(identifier: string): void {
  buckets.delete(identifier);
}

/** 仅测试用 */
export function resetLoginGuard(): void {
  buckets.clear();
}
