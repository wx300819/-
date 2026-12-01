import { describe, expect, it } from 'vitest';
import { deriveMapStatus, shouldExposeExactLocation, isContentVisibleToViewer, canEditContent } from '../src/derive';

describe('deriveMapStatus —— 地图状态派生优先级', () => {
  it('已故优先级最高', () => {
    expect(
      deriveMapStatus({ isDeceased: true, isMissing: true, health: 'INJURED', neutered: true }),
    ).toBe('DECEASED');
  });

  it('失踪高于受伤', () => {
    expect(deriveMapStatus({ isMissing: true, health: 'INJURED' })).toBe('MISSING');
  });

  it('治疗中 -> 已送医', () => {
    expect(deriveMapStatus({ health: 'UNDER_TREATMENT' })).toBe('HOSPITALIZED');
  });

  it('受伤/生病 -> 需救助', () => {
    expect(deriveMapStatus({ health: 'INJURED' })).toBe('NEEDS_RESCUE');
    expect(deriveMapStatus({ health: 'ILL' })).toBe('NEEDS_RESCUE');
  });

  it('需救助高于已绝育（一只绝育过的猫又受伤了，地图上要显示需救助）', () => {
    expect(deriveMapStatus({ health: 'INJURED', neutered: true, earTip: true })).toBe('NEEDS_RESCUE');
  });

  it('耳标或绝育字段任一为真 -> 已绝育', () => {
    expect(deriveMapStatus({ earTip: true })).toBe('NEUTERED');
    expect(deriveMapStatus({ neutered: true })).toBe('NEUTERED');
  });

  it('什么都不填 -> 正常', () => {
    expect(deriveMapStatus({})).toBe('NORMAL');
    expect(deriveMapStatus({ health: 'HEALTHY' })).toBe('NORMAL');
  });
});

describe('位置暴露规则', () => {
  it('访客永远拿不到精确坐标', () => {
    expect(
      shouldExposeExactLocation({ locationPrivacy: 'DEFAULT', isAuthenticated: false, isOwnerOrAdmin: false }),
    ).toBe(false);
  });

  it('登录用户默认可见精确坐标', () => {
    expect(
      shouldExposeExactLocation({ locationPrivacy: 'DEFAULT', isAuthenticated: true, isOwnerOrAdmin: false }),
    ).toBe(true);
  });

  it('猫的主人开了 FUZZY_ALWAYS 后，其他登录用户也只看模糊点', () => {
    expect(
      shouldExposeExactLocation({ locationPrivacy: 'FUZZY_ALWAYS', isAuthenticated: true, isOwnerOrAdmin: false }),
    ).toBe(false);
  });

  it('作者本人与管理员永远可见精确坐标', () => {
    expect(
      shouldExposeExactLocation({ locationPrivacy: 'FUZZY_ALWAYS', isAuthenticated: true, isOwnerOrAdmin: true }),
    ).toBe(true);
  });
});

describe('内容可见性', () => {
  it('待审核内容只有作者与管理员可见', () => {
    expect(isContentVisibleToViewer({ reviewStatus: 'PENDING', ownerId: 'u1', viewerId: undefined })).toBe(false);
    expect(isContentVisibleToViewer({ reviewStatus: 'PENDING', ownerId: 'u1', viewerId: 'u1' })).toBe(true);
    expect(
      isContentVisibleToViewer({ reviewStatus: 'PENDING', ownerId: 'u1', viewerId: 'admin', viewerRole: 'ADMIN' }),
    ).toBe(true);
  });

  it('已通过内容所有人可见', () => {
    expect(isContentVisibleToViewer({ reviewStatus: 'APPROVED', ownerId: 'u1', viewerId: 'u2' })).toBe(true);
  });

  it('已下架内容连作者自己都看不到（除了管理员）', () => {
    expect(isContentVisibleToViewer({ reviewStatus: 'HIDDEN', ownerId: 'u1', viewerId: 'u1' })).toBe(false);
    expect(
      isContentVisibleToViewer({ reviewStatus: 'HIDDEN', ownerId: 'u1', viewerId: 'admin', viewerRole: 'ADMIN' }),
    ).toBe(true);
  });

  it('编辑权限：本人或管理员', () => {
    expect(canEditContent({ ownerId: 'u1', viewerId: 'u1' })).toBe(true);
    expect(canEditContent({ ownerId: 'u1', viewerId: 'u2' })).toBe(false);
    expect(canEditContent({ ownerId: 'u1', viewerId: 'admin', viewerRole: 'ADMIN' })).toBe(true);
    expect(canEditContent({ ownerId: 'u1' })).toBe(false);
  });
});
