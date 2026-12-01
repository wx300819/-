import bcrypt from 'bcryptjs';
import { env } from '../env';

/**
 * 密码哈希。
 *
 * 为什么用 bcryptjs 而不是原生 bcrypt：原生模块在 Windows 上装它需要
 * Python + Visual Studio Build Tools，校园机器基本装不出来；bcryptjs 是纯 JS
 * 实现同一算法（$2a$ 前缀，与原生 bcrypt 完全兼容），代价是慢 2~3 倍，
 * 在 BCRYPT_ROUNDS=10 下约 60~80ms，对登录接口完全可以接受。
 */
export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, env.BCRYPT_ROUNDS);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  try {
    return await bcrypt.compare(plain, hash);
  } catch {
    // hash 格式损坏时不要抛 500 暴露内部状态，按"密码错误"处理
    return false;
  }
}
