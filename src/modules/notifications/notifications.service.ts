// backend/src/modules/notifications/notifications.service.ts

import { prisma } from '../../config/database';
import { cdnUrlOrNull } from '../../utils/mediaUrl';
import { NotFoundError, ForbiddenError } from '../../utils/errors';
import { ok, err, type Result } from '../../utils/response';
import { buildPaginationMeta, buildCursorWhere } from '../../utils/pagination';
import type { NotificationDto } from './notifications.schema';
import type { PaginatedResult } from '../../types/index';
import type { Notification, User } from '@prisma/client';

type NotifWithActor = Notification & { actor: User | null };

const toDto = (n: NotifWithActor): NotificationDto => ({
  id: n.id,
  type: n.type,
  actorId: n.actorId ?? null,
  actorUsername: n.actor?.username ?? null,
  actorAvatarUrl: cdnUrlOrNull(n.actor?.avatarKey ?? null),
  entityId: n.entityId ?? null,
  entityType: n.entityType ?? null,
  message: n.message ?? null,
  isRead: n.isRead,
  createdAt: n.createdAt.toISOString(),
});

export const listNotifications = async (
  userId: string,
  cursor: string | null,
  limit: number,
): Promise<Result<PaginatedResult<NotificationDto>>> => {
  const cursorClause = buildCursorWhere(cursor);

  const notifications = await prisma.notification.findMany({
    where: { userId },
    include: { actor: true },
    orderBy: { createdAt: 'desc' },
    take: limit,
    ...cursorClause,
  });

  const items = notifications.map((n) => toDto(n as NotifWithActor));
  const meta = buildPaginationMeta(items, limit, (item) => item.id);

  return ok({ items, ...meta });
};

export const markRead = async (userId: string, notifId: string): Promise<Result<void>> => {
  const notif = await prisma.notification.findFirst({ where: { id: notifId } });
  if (!notif) return err(new NotFoundError('Notification'));
  if (notif.userId !== userId) return err(new ForbiddenError('Cannot mark another user\'s notification'));

  await prisma.notification.update({ where: { id: notifId }, data: { isRead: true } });
  return ok(undefined);
};

export const markAllRead = async (userId: string): Promise<Result<void>> => {
  await prisma.notification.updateMany({
    where: { userId, isRead: false },
    data: { isRead: true },
  });
  return ok(undefined);
};

export const deleteNotification = async (userId: string, notifId: string): Promise<Result<void>> => {
  const notif = await prisma.notification.findFirst({ where: { id: notifId } });
  if (!notif) return err(new NotFoundError('Notification'));
  if (notif.userId !== userId) return err(new ForbiddenError('Cannot delete another user\'s notification'));

  await prisma.notification.update({ where: { id: notifId }, data: { deletedAt: new Date() } });
  return ok(undefined);
};
