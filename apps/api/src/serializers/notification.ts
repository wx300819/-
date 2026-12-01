import type { Notification } from '@prisma/client';
import type { NotificationType } from '@catmap/shared';
import type { NotificationDto } from '@catmap/shared';

/** 通知实体 → 前端 DTO（只输出展示需要的字段，不外泄 userId） */
export function toNotificationDto(notification: Notification): NotificationDto {
  const dto: NotificationDto = {
    id: notification.id,
    type: notification.type as NotificationType,
    title: notification.title,
    body: notification.body,
    linkPath: notification.linkPath,
    readAt: notification.readAt ? notification.readAt.toISOString() : null,
    createdAt: notification.createdAt.toISOString(),
  };
  return dto;
}
