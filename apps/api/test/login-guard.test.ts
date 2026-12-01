import { describe, expect, it } from 'vitest';
import { checkLock, recordFailure, recordSuccess, resetLoginGuard } from '../src/lib/login-guard';

describe('登录失败锁定', () => {
  it('连续失败 10 次后被锁定', () => {
    resetLoginGuard();
    const id = '13800000000';
    for (let i = 0; i < 9; i += 1) {
      recordFailure(id);
      expect(checkLock(id).locked).toBe(false);
    }
    recordFailure(id);
    const state = checkLock(id);
    expect(state.locked).toBe(true);
    expect(state.retryAfterSec).toBeGreaterThan(0);
  });

  it('登录成功后清零，不再锁定', () => {
    resetLoginGuard();
    const id = '13800000001';
    for (let i = 0; i < 9; i += 1) recordFailure(id);
    recordSuccess(id);
    expect(checkLock(id).locked).toBe(false);
  });

  it('不同标识互不影响', () => {
    resetLoginGuard();
    for (let i = 0; i < 10; i += 1) recordFailure('a@csu.edu.cn');
    expect(checkLock('a@csu.edu.cn').locked).toBe(true);
    expect(checkLock('b@csu.edu.cn').locked).toBe(false);
  });
});
