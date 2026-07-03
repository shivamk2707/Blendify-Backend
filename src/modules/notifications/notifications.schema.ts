// backend/src/modules/notifications/notifications.schema.ts

import { z } from 'zod';

export const NotificationIdParamSchema = z.object({
  id: z.string().uuid('Invalid notification ID'),
});

export const NotificationDtoSchema = z.object({
  id: z.string(),
  type: z.string(),
  actorId: z.string().nullable(),
  actorUsername: z.string().nullable(),
  actorAvatarUrl: z.string().nullable(),
  entityId: z.string().nullable(),
  entityType: z.string().nullable(),
  message: z.string().nullable(),
  isRead: z.boolean(),
  createdAt: z.string(),
});

export type NotificationDto = z.infer<typeof NotificationDtoSchema>;

export const listNotificationsJsonSchema = {
  tags: ['notifications'],
  summary: 'Get notifications (cursor paginated)',
  security: [{ bearerAuth: [] }],
};

export const markReadJsonSchema = {
  tags: ['notifications'],
  summary: 'Mark a notification as read',
  security: [{ bearerAuth: [] }],
};

export const markAllReadJsonSchema = {
  tags: ['notifications'],
  summary: 'Mark all notifications as read',
  security: [{ bearerAuth: [] }],
};
