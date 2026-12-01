import type {
  CatStatus as PrismaCatStatus,
  CampusCode as PrismaCampusCode,
  CoatColor as PrismaCoatColor,
  HealthStatus as PrismaHealthStatus,
  LocationPrivacy as PrismaLocationPrivacy,
  NotificationType as PrismaNotificationType,
  ReviewStatus as PrismaReviewStatus,
  Role as PrismaRole,
  Sex as PrismaSex,
  SightingKind as PrismaSightingKind,
  Temperament as PrismaTemperament,
  UserStatus as PrismaUserStatus,
} from '@prisma/client';
import type {
  CatStatus,
  CampusCode,
  CoatColor,
  HealthStatus,
  LocationPrivacy,
  NotificationType,
  ReviewStatus,
  Role,
  Sex,
  SightingKind,
  Temperament,
  UserStatus,
} from '@catmap/shared';

/**
 * 编译期枚举一致性断言。
 *
 * @catmap/shared 的枚举是唯一事实来源，Prisma schema 里的 enum 是它的数据库投影。
 * 两边一旦不同步（比如共享包加了新状态但忘记改 schema），这里编译不过 ——
 * 比等到线上写入报错便宜得多。
 */
type Exact<A extends string, B extends string> = [A] extends [B]
  ? [B] extends [A]
    ? true
    : false
  : false;

/* eslint-disable @typescript-eslint/no-unused-vars */
const _role: Exact<Role, PrismaRole> = true;
const _userStatus: Exact<UserStatus, PrismaUserStatus> = true;
const _privacy: Exact<LocationPrivacy, PrismaLocationPrivacy> = true;
const _campus: Exact<CampusCode, PrismaCampusCode> = true;
const _sex: Exact<Sex, PrismaSex> = true;
const _coat: Exact<CoatColor, PrismaCoatColor> = true;
const _health: Exact<HealthStatus, PrismaHealthStatus> = true;
const _catStatus: Exact<CatStatus, PrismaCatStatus> = true;
const _temper: Exact<Temperament, PrismaTemperament> = true;
const _kind: Exact<SightingKind, PrismaSightingKind> = true;
const _review: Exact<ReviewStatus, PrismaReviewStatus> = true;
const _notify: Exact<NotificationType, PrismaNotificationType> = true;
