/**
 * 枚举字典 —— 与 prisma/schema.prisma 中的 enum 一一对应。
 *
 * 为什么不用 TypeScript 的 `enum`：
 *   1. `enum` 会生成运行时 IIFE，Vite 打包与 `isolatedModules` 下容易踩坑；
 *   2. 我们既要「值」也要「类型」，用 `as const` 对象 + `typeof` 推导两者都能拿到；
 *   3. 与 Prisma 生成的 `enum Role { USER = 'USER' }` 结构完全同形。
 *
 * 防漂移：apps/api/src/lib/enum-parity.ts 里有编译期断言，
 * 只要 Prisma schema 改了枚举而这里没同步，`pnpm typecheck` 会直接报错。
 */

export const ROLES = {
  USER: 'USER',
  ADMIN: 'ADMIN',
} as const;
export type Role = (typeof ROLES)[keyof typeof ROLES];

export const USER_STATUSES = {
  ACTIVE: 'ACTIVE',
  BANNED: 'BANNED',
  /** 用户自助注销：数据软删除，历史内容保留但匿名显示 */
  DELETED: 'DELETED',
} as const;
export type UserStatus = (typeof USER_STATUSES)[keyof typeof USER_STATUSES];

export const LOCATION_PRIVACIES = {
  DEFAULT: 'DEFAULT',
  FUZZY_ALWAYS: 'FUZZY_ALWAYS',
} as const;
export type LocationPrivacy = (typeof LOCATION_PRIVACIES)[keyof typeof LOCATION_PRIVACIES];

export const CAMPUS_CODES = {
  MAIN: 'MAIN',
  LUNAN: 'LUNAN',
  XIAOXIANG: 'XIAOXIANG',
  TIANXIN: 'TIANXIN',
  KAIFU: 'KAIFU',
  XINGLIN: 'XINGLIN',
} as const;
export type CampusCode = (typeof CAMPUS_CODES)[keyof typeof CAMPUS_CODES];

export const SEXES = {
  MALE: 'MALE',
  FEMALE: 'FEMALE',
  UNKNOWN: 'UNKNOWN',
} as const;
export type Sex = (typeof SEXES)[keyof typeof SEXES];

export const COAT_COLORS = {
  ORANGE: 'ORANGE',
  TABBY: 'TABBY',
  CALICO: 'CALICO',
  TORTOISESHELL: 'TORTOISESHELL',
  COW: 'COW',
  BLACK: 'BLACK',
  WHITE: 'WHITE',
  GRAY: 'GRAY',
  OTHER: 'OTHER',
} as const;
export type CoatColor = (typeof COAT_COLORS)[keyof typeof COAT_COLORS];

export const HEALTH_STATUSES = {
  HEALTHY: 'HEALTHY',
  INJURED: 'INJURED',
  ILL: 'ILL',
  UNDER_TREATMENT: 'UNDER_TREATMENT',
  UNKNOWN: 'UNKNOWN',
} as const;
export type HealthStatus = (typeof HEALTH_STATUSES)[keyof typeof HEALTH_STATUSES];

export const CAT_STATUSES = {
  NORMAL: 'NORMAL',
  NEUTERED: 'NEUTERED',
  NEEDS_RESCUE: 'NEEDS_RESCUE',
  HOSPITALIZED: 'HOSPITALIZED',
  MISSING: 'MISSING',
  DECEASED: 'DECEASED',
} as const;
export type CatStatus = (typeof CAT_STATUSES)[keyof typeof CAT_STATUSES];

export const TEMPERAMENTS = {
  FRIENDLY: 'FRIENDLY',
  WARY: 'WARY',
  AGGRESSIVE: 'AGGRESSIVE',
  UNKNOWN: 'UNKNOWN',
} as const;
export type Temperament = (typeof TEMPERAMENTS)[keyof typeof TEMPERAMENTS];

export const SIGHTING_KINDS = {
  OBSERVATION: 'OBSERVATION',
  CHECKIN: 'CHECKIN',
} as const;
export type SightingKind = (typeof SIGHTING_KINDS)[keyof typeof SIGHTING_KINDS];

export const REVIEW_STATUSES = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  HIDDEN: 'HIDDEN',
} as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[keyof typeof REVIEW_STATUSES];

export const MEDIA_STATUSES = {
  ACTIVE: 'ACTIVE',
  ORPHAN: 'ORPHAN',
} as const;
export type MediaStatus = (typeof MEDIA_STATUSES)[keyof typeof MEDIA_STATUSES];

export const COMMENT_STATUSES = {
  ACTIVE: 'ACTIVE',
  HIDDEN: 'HIDDEN',
  DELETED: 'DELETED',
} as const;
export type CommentStatus = (typeof COMMENT_STATUSES)[keyof typeof COMMENT_STATUSES];

export const REPORT_TARGET_TYPES = {
  CAT: 'CAT',
  SIGHTING: 'SIGHTING',
  COMMENT: 'COMMENT',
  USER: 'USER',
} as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[keyof typeof REPORT_TARGET_TYPES];

export const REPORT_REASONS = {
  WRONG_INFO: 'WRONG_INFO',
  DUPLICATE: 'DUPLICATE',
  ABUSIVE: 'ABUSIVE',
  PRIVACY: 'PRIVACY',
  SPAM: 'SPAM',
  OTHER: 'OTHER',
} as const;
export type ReportReason = (typeof REPORT_REASONS)[keyof typeof REPORT_REASONS];

export const REPORT_STATUSES = {
  PENDING: 'PENDING',
  RESOLVED: 'RESOLVED',
  DISMISSED: 'DISMISSED',
} as const;
export type ReportStatus = (typeof REPORT_STATUSES)[keyof typeof REPORT_STATUSES];

export const NOTIFICATION_TYPES = {
  CAT_UPDATED: 'CAT_UPDATED',
  COMMENT_REPLIED: 'COMMENT_REPLIED',
  CAT_APPROVED: 'CAT_APPROVED',
  CAT_REJECTED: 'CAT_REJECTED',
  SIGHTING_APPROVED: 'SIGHTING_APPROVED',
  SIGHTING_REJECTED: 'SIGHTING_REJECTED',
  CAT_MERGED: 'CAT_MERGED',
  SYSTEM: 'SYSTEM',
} as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[keyof typeof NOTIFICATION_TYPES];

/** 把任意枚举对象转成 zod 可用的字面量联合（便于 `z.enum(...)`） */
export function enumValues<T extends Record<string, string>>(obj: T): [T[keyof T], ...T[keyof T][]] {
  const values = Object.values(obj) as T[keyof T][];
  return [values[0], ...values.slice(1)];
}
