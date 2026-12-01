import jwt from 'jsonwebtoken';
import type { Role } from '@catmap/shared';
import { env } from '../env';
import { ApiError } from './api-error';

export interface AccessTokenPayload {
  /** 用户 id */
  sub: string;
  role: Role;
  /** token 类型，防止 refresh token 被当 access token 用 */
  typ: 'access';
  jti: string;
  iat: number;
  exp: number;
}

export interface SignAccessTokenInput {
  userId: string;
  role: Role;
}

/** 签发 access token（短效，默认 15 分钟） */
export function signAccessToken(input: SignAccessTokenInput): {
  token: string;
  expiresIn: number;
} {
  const jti = crypto.randomUUID();
  const token = jwt.sign(
    { sub: input.userId, role: input.role, typ: 'access' } satisfies Omit<AccessTokenPayload, 'jti' | 'iat' | 'exp'>,
    env.JWT_ACCESS_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: env.JWT_ACCESS_TTL_SEC,
      jwtid: jti,
      issuer: 'csu-cat-map',
      audience: 'csu-cat-map-web',
    },
  );
  return { token, expiresIn: env.JWT_ACCESS_TTL_SEC };
}

/** 校验 access token；失败时抛出可映射到统一错误码的 ApiError */
export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
      issuer: 'csu-cat-map',
      audience: 'csu-cat-map-web',
    }) as jwt.JwtPayload;

    if (payload.typ !== 'access' || typeof payload.sub !== 'string') {
      throw new ApiError('TOKEN_INVALID');
    }
    return {
      sub: payload.sub,
      role: payload.role as Role,
      typ: 'access',
      jti: String(payload.jti ?? ''),
      iat: Number(payload.iat ?? 0),
      exp: Number(payload.exp ?? 0),
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof jwt.TokenExpiredError) throw new ApiError('TOKEN_EXPIRED');
    throw new ApiError('TOKEN_INVALID');
  }
}
