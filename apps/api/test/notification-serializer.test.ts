import { describe, expect, it } from 'vitest';
import type { Notification } from '@prisma/client';
import { toNotificationDto } from '../src/serializers/notification';

function makeNotification(overrides: Partial<Notification> = {}): Notification {
  return {
    id: 'n1',
    userId: 'u1',
    type: 'CAT_APPROVED',
    title: '猫档案审核通过',
    body: '「橘子」已经出现在地图上了',
    linkPath: '/cats/c1',
    readAt: null,
    createdAt: new Date('2026-03-01T10:00:00.000Z'),
    ...overrides,
  } as Notification;
}

describe('toNotificationDto', () => {
  it('保留展示字段，时间转 ISO', () => {
    const dto = toNotificationDto(makeNotification());
    expect(dto).toEqual({
      id: 'n1',
      type: 'CAT_APPROVED',
      title: '猫档案审核通过',
      body: '「橘子」已经出现在地图上了',
      linkPath: '/cats/c1',
      readAt: null,
      createdAt: '2026-03-01T10:00:00.000Z',
    });
  });

  it('已读时 readAt 是 ISO 字符串', () => {
    const dto = toNotificationDto(makeNotification({ readAt: new Date('2026-03-02T08:30:00.000Z') }));
    expect(dto.readAt).toBe('2026-03-02T08:30:00.000Z');
  });

  it('不外泄 userId —— 通知是自己看自己的，带上用户 id 没有意义反而增加泄露面', () => {
    const dto = toNotificationDto(makeNotification());
    expect(JSON.stringify(dto)).not.toContain('"u1"');
    expect(dto).not.toHaveProperty('userId');
  });
});
