import type { CatStatus, HealthStatus, ReviewStatus, Role } from './enums';

/**
 * 地图状态的唯一派生入口。
 *
 * 需求里的「正常 / 已绝育 / 需救助 / 已送医 / 失踪 / 已故」不是互斥的客观事实，
 * 而是由「是否已故、是否失踪、健康状况、是否绝育」四种正交事实投影出来的一个
 * 用于上色的标签。我们把真相存成结构化字段，把投影结果存成 mapStatus（可索引、
 * 可筛选），并保证投影只在这一处发生 —— 否则各处判断顺序不同就会漂移。
 *
 * 优先级 = 地图上「最该被看见」的语义优先：
 *   已故 > 失踪 > 治疗中(已送医) > 受伤/生病(需救助) > 已绝育 > 正常
 */
export interface CatStatusInput {
  isDeceased?: boolean | null;
  isMissing?: boolean | null;
  health?: HealthStatus | null;
  neutered?: boolean | null;
  earTip?: boolean | null;
}

export function deriveMapStatus(cat: CatStatusInput): CatStatus {
  if (cat.isDeceased) return 'DECEASED';
  if (cat.isMissing) return 'MISSING';
  if (cat.health === 'UNDER_TREATMENT') return 'HOSPITALIZED';
  if (cat.health === 'INJURED' || cat.health === 'ILL') return 'NEEDS_RESCUE';
  if (cat.earTip || cat.neutered) return 'NEUTERED';
  return 'NORMAL';
}

/** 内容是否对「当前浏览者」可见（地图/详情/时间线共用同一套判定） */
export function isContentVisibleToViewer(args: {
  reviewStatus: ReviewStatus;
  ownerId: string;
  viewerId?: string | null;
  viewerRole?: Role | null;
}): boolean {
  const { reviewStatus, ownerId, viewerId, viewerRole } = args;
  if (viewerRole === 'ADMIN') return true;
  // 被下架（HIDDEN）的内容对所有人隐藏，包括作者本人；作者只能看到自己的待审/被拒内容
  if (reviewStatus === 'HIDDEN') return false;
  if (viewerId && viewerId === ownerId) return true;
  return reviewStatus === 'APPROVED';
}

/** 是否有权编辑/删除某条内容（作者本人或管理员） */
export function canEditContent(args: {
  ownerId: string;
  viewerId?: string | null;
  viewerRole?: Role | null;
}): boolean {
  if (!args.viewerId) return false;
  if (args.viewerRole === 'ADMIN') return true;
  return args.viewerId === args.ownerId;
}

/**
 * 某条内容是否应该对访客/登录用户返回「精确坐标」。
 * - FUZZY_ALWAYS：所有人都只拿模糊点
 * - DEFAULT：登录用户拿精确点，访客拿模糊点；作者本人与管理员永远精确
 */
export function shouldExposeExactLocation(args: {
  locationPrivacy: 'DEFAULT' | 'FUZZY_ALWAYS';
  isAuthenticated: boolean;
  isOwnerOrAdmin: boolean;
}): boolean {
  if (args.isOwnerOrAdmin) return true;
  if (args.locationPrivacy === 'FUZZY_ALWAYS') return false;
  return args.isAuthenticated;
}
