import { createHash, createHmac } from 'node:crypto';
import { LIMITS } from '@catmap/shared';
import { env, fuzzySecret } from '../env';

/**
 * 猫级模糊点。
 *
 * 为什么不是「每次返回时随机偏移一点」：
 * 攻击者刷新 20 次取平均就能把真实位置还原出来。所以偏移必须由
 * HMAC(密钥, `cat:${catId}`) 派生 —— 同一只猫永远偏移到同一个方向，
 * 但不知道密钥的人无法预测、也无法通过多次采样求均值。
 *
 * 为什么半径取 40~100 米而不是固定 100 米：
 * 固定半径时，多个模糊点会落在以真实点为圆心的同一个圆上，
 * 三角定位反而更容易；随机的半径让圆不确定。最小 40 米是为了让
 * 「模糊」在校园尺度上仍能指到某栋楼附近（小于 40 米基本等于精确）。
 */
export interface FuzzyPoint {
  lat: number;
  lng: number;
  /** 实际使用的偏移半径（米），便于日志与测试断言 */
  radiusM: number;
}

export function computeFuzzyPoint(realLat: number, realLng: number, catId: string): FuzzyPoint {
  const digest = createHmac('sha256', fuzzySecret).update(`cat:${catId}`).digest();

  // 用前 4 字节定方向、接下来 4 字节定半径，互不相关
  const angle = (digest.readUInt32BE(0) / 0xffffffff) * Math.PI * 2;
  const maxRadius = Math.min(env.FUZZY_RADIUS_M, LIMITS.fuzzyRadiusMaxM);
  const minRadius = Math.min(LIMITS.fuzzyRadiusMinM, maxRadius);
  const radiusM = minRadius + (digest.readUInt32BE(4) / 0xffffffff) * (maxRadius - minRadius);

  const dLat = (radiusM * Math.cos(angle)) / 111_320;
  const dLng =
    (radiusM * Math.sin(angle)) / (111_320 * Math.cos((realLat * Math.PI) / 180));

  return {
    lat: Number((realLat + dLat).toFixed(6)),
    lng: Number((realLng + dLng).toFixed(6)),
    radiusM: Math.round(radiusM),
  };
}

/** 给字符串做稳定哈希，用于对象键与去重（不涉及安全，用 sha256 即可） */
export function sha256Hex(input: Buffer | string): string {
  return createHash('sha256').update(input).digest('hex');
}
