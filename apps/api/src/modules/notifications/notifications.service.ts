import { Prisma, type NotificationType } from '@prisma/client';
import type { NotificationDto, NotificationList } from '@catmap/shared';
import { prisma } from '../../lib/prisma';
import { ApiError } from '../../lib/api-error';
import { toNotificationDto } from '../../serializers/notification';

export interface NotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string | null;
  linkPath?: string | null;
}

/**
 * 批量写通知（必须在事务里调用，和业务状态变更同生共死）。
 *
 * 未读数冗余在 users.unreadNotificationCount 上：移动端每次进「我的」
 * 都要显示小红点，不能每次都 COUNT 一遍 notifications。
 */
export async function pushNotifications(
  tx: Prisma.TransactionClient,
  items: NotificationInput[],
): Promise<number> {
  if (items.length === 0) return 0;

  await tx.notification.createMany({
    data: items.map((item) => ({
      userId: item.userId,
      type: item.type,
      title: item.title,
      body: item.body ?? null,
      linkPath: item.linkPath ?? null,
    })),
  });

  // 同一个人收到多条时只 update 一次
  const perUser = new Map<string, number>();
  for (const item of items) perUser.set(item.userId, (perUser.get(item.userId) ?? 0) + 1);
  for (const [userId, increment] of perUser) {
    await tx.user.update({
      where: { id: userId },
      data: { unreadNotificationCount: { increment } },
    });
  }

  return items.length;
}

export async function listNotifications(
  userId: string,
  query: { page: number; pageSize: number; unreadOnly: boolean },
): Promise<NotificationList> {
  const where: Prisma.NotificationWhereInput = {
    userId,
    ...(query.unreadOnly ? { readAt: null } : {}),
  };

  const [rows, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);

  return {
    items: rows.map(toNotificationDto),
    unreadCount,
    page: query.page,
    pageSize: query.pageSize,
    total,
    hasMore: query.page * query.pageSize < total,
  };
}

/** 标记单条已读（幂等：重复标记不会把未读数减成负数） */
export async function markNotificationRead(userId: string, id: string): Promise<NotificationDto> {
  const notification = await prisma.notification.findFirst({ where: { id, userId } });
  if (!notification) throw ApiError.notFound('通知不存在或不属于你');

  if (notification.readAt) return toNotificationDto(notification);

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.notification.update({ where: { id }, data: { readAt: new Date() } });
    await tx.user.updateMany({
      where: { id: userId, unreadNotificationCount: { gt: 0 } },
      data: { unreadNotificationCount: { decrement: 1 } },
    });
    return row;
  });

  return toNotificationDto(updated);
}

/** 全部标记已读，返回受影响条数 */
export async function markAllNotificationsRead(userId: string): Promise<{ updated: number }> {
  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: now },
    });
    await tx.user.updateMany({
      where: { id: userId },
      data: { unreadNotificationCount: 0 },
    });
    return updated.count;
  });
  return { updated: result };
}

/**
 * 给"关注了这只猫的人"推新动态。
 *
 * 放在通知模块而不是互动模块，是为了避免 cats.write.service ↔ interactions.service
 * 互相 import 形成环（观测写入时要调它，它又要调写服务里的聚合重算）。
 *
 * 只对观测发通知、打卡不发：一只猫一天可能被好几个人打卡，
 * 每条都通知会把关注列表变成噪音。
 */
export async function notifyFollowers(
  tx: Prisma.TransactionClient,
  cat: { id: string; name: string | null },
  actorId: string,
): Promise<void> {
  const follows = await tx.catFollow.findMany({
    where: { catId: cat.id, userId: { not: actorId } },
    select: { id: true, userId: true },
  });
  if (follows.length === 0) return;

  await pushNotifications(
    tx,
    follows.map((follow) => ({
      userId: follow.userId,
      type: 'CAT_UPDATED' as const,
      title: `「${cat.name ?? '这只猫'}」有新动态`,
      body: '你关注的猫又出现了，点开看看',
      linkPath: `/cats/${cat.id}`,
    })),
  );

  await tx.catFollow.updateMany({
    where: { id: { in: follows.map((follow) => follow.id) } },
    data: { lastNotifiedAt: new Date() },
  });
}
