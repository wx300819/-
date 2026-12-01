import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/lib/api-error';
import { signAccessToken, verifyAccessToken } from '../src/lib/jwt';

const SECRET = process.env.JWT_ACCESS_SECRET as string;

describe('access token', () => {
  it('签发后可以验证，sub/role 正确', () => {
    const { token, expiresIn } = signAccessToken({ userId: '11111111-1111-1111-1111-111111111111', role: 'USER' });
    const payload = verifyAccessToken(token);
    expect(payload.sub).toBe('11111111-1111-1111-1111-111111111111');
    expect(payload.role).toBe('USER');
    expect(payload.typ).toBe('access');
    expect(expiresIn).toBe(900);
  });

  it('被篡改的 token 验证失败', () => {
    const { token } = signAccessToken({ userId: 'u1', role: 'USER' });
    const tampered = `${token.slice(0, -3)}abc`;
    expect(() => verifyAccessToken(tampered)).toThrowError(ApiError);
  });

  it('过期 token 报 TOKEN_EXPIRED', () => {
    const expired = jwt.sign(
      { sub: 'u1', role: 'USER', typ: 'access' },
      SECRET,
      { algorithm: 'HS256', expiresIn: -10, issuer: 'csu-cat-map', audience: 'csu-cat-map-web' },
    );
    try {
      verifyAccessToken(expired);
      throw new Error('应当抛出过期错误');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).code).toBe('TOKEN_EXPIRED');
    }
  });

  it('typ 不是 access 的 token（例如 refresh）被拒绝', () => {
    const wrongType = jwt.sign(
      { sub: 'u1', role: 'USER', typ: 'refresh' },
      SECRET,
      { algorithm: 'HS256', expiresIn: 60, issuer: 'csu-cat-map', audience: 'csu-cat-map-web' },
    );
    try {
      verifyAccessToken(wrongType);
      throw new Error('应当拒绝 refresh 类型');
    } catch (err) {
      expect((err as ApiError).code).toBe('TOKEN_INVALID');
    }
  });

  it('用别的密钥签发的 token 被拒绝', () => {
    const forged = jwt.sign({ sub: 'u1', role: 'ADMIN', typ: 'access' }, 'x'.repeat(40), {
      algorithm: 'HS256',
      expiresIn: 60,
      issuer: 'csu-cat-map',
      audience: 'csu-cat-map-web',
    });
    expect(() => verifyAccessToken(forged)).toThrowError(ApiError);
  });
});
