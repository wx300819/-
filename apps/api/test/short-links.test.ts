import { describe, expect, it } from 'vitest';
import { SHORT_LINK_ALPHABET, randomCode } from '../src/modules/short-links/short-links.service';
import { LIMITS } from '@catmap/shared';

/**
 * 短链 code 的两条硬要求：
 * 1. 长度/字符集稳定（URL 里出现奇怪的字符会被某些客户端截断）；
 * 2. 不能有 l/o/0/1 —— 用户在群里看到短链，常常是手抄或语音念给别人的。
 */
describe('短链 code', () => {
  it('默认长度等于 LIMITS.shortCodeLength', () => {
    expect(randomCode()).toHaveLength(LIMITS.shortCodeLength);
    expect(LIMITS.shortCodeLength).toBe(7);
  });

  it('只使用约定的字母表，且不含易混字符', () => {
    for (let i = 0; i < 50; i += 1) {
      const code = randomCode();
      for (const ch of code) {
        expect(SHORT_LINK_ALPHABET).toContain(ch);
      }
      expect(code).not.toMatch(/[lo01]/);
    }
  });

  it('字母表本身是小写字母 + 数字，且无重复字符', () => {
    expect(SHORT_LINK_ALPHABET).toMatch(/^[a-z0-9]+$/);
    expect(new Set(SHORT_LINK_ALPHABET).size).toBe(SHORT_LINK_ALPHABET.length);
  });

  it('连续生成基本不会撞车（抽样 200 次）', () => {
    const codes = new Set(Array.from({ length: 200 }, () => randomCode()));
    // 32^7 的空间里抽 200 个，撞一个的概率极低；真撞了说明随机源有问题
    expect(codes.size).toBeGreaterThan(195);
  });

  it('支持自定义长度（用于将来更短的分享码）', () => {
    expect(randomCode(4)).toHaveLength(4);
  });
});
