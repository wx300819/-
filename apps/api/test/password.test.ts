import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/lib/password';

describe('密码哈希', () => {
  it('哈希后可验证，且哈希值不等于明文', async () => {
    const plain = 'Passw0rd!2026';
    const hash = await hashPassword(plain);
    expect(hash).not.toBe(plain);
    expect(hash.startsWith('$2')).toBe(true);
    await expect(verifyPassword(plain, hash)).resolves.toBe(true);
  });

  it('错误密码验证失败', async () => {
    const hash = await hashPassword('correct-horse-1');
    await expect(verifyPassword('wrong-horse-1', hash)).resolves.toBe(false);
  });

  it('相同密码两次哈希不同（含随机盐），但都能验证通过', async () => {
    const a = await hashPassword('SamePass123');
    const b = await hashPassword('SamePass123');
    expect(a).not.toBe(b);
    await expect(verifyPassword('SamePass123', a)).resolves.toBe(true);
    await expect(verifyPassword('SamePass123', b)).resolves.toBe(true);
  });

  it('哈希串损坏时返回 false 而不是抛错', async () => {
    await expect(verifyPassword('whatever1', 'not-a-bcrypt-hash')).resolves.toBe(false);
  });
});
