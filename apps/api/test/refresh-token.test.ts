import { describe, expect, it } from 'vitest';
import { generateRawToken, hashToken } from '../src/lib/refresh-tokens';

describe('refresh token 工具函数', () => {
  it('哈希是确定的 sha256（64 位十六进制）', () => {
    const raw = 'abc';
    expect(hashToken(raw)).toBe(hashToken(raw));
    expect(hashToken(raw)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('不同原始 token 哈希不同', () => {
    expect(hashToken('a')).not.toBe(hashToken('b'));
  });

  it('生成的 token 足够长且每次不同', () => {
    const a = generateRawToken();
    const b = generateRawToken();
    expect(a).not.toBe(b);
    // 48 字节 base64url ≈ 64 字符
    expect(a.length).toBeGreaterThanOrEqual(60);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});
