// backend/src/modules/notifications/notifications.controller.ts

import type { FastifyRequest, FastifyReply } from 'fastify';
import * as NotifService from './notifications.service';
import { NotificationIdParamSchema } from './notifications.schema';
import { successResponse } from '../../utils/response';
import { ValidationError } from '../../utils/errors';
import { parsePaginationParams } from '../../utils/pagination';

export const listNotifications = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const { cursor, limit } = parsePaginationParams(req.query as Record<string, string>);
  const result = await NotifService.listNotifications(req.user.id, cursor, limit);
  if (!result.ok) throw result.error;
  const { items, nextCursor, hasMore } = result.data;
  return reply.status(200).send(successResponse(items, { cursor: null, nextCursor, hasMore }));
};

export const markRead = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = NotificationIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ValidationError('Invalid notification ID');
  const result = await NotifService.markRead(req.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse({ read: true }));
};

export const markAllRead = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const result = await NotifService.markAllRead(req.user.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse({ read: true }));
};

export const deleteNotification = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = NotificationIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ValidationError('Invalid notification ID');
  const result = await NotifService.deleteNotification(req.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(204).send();
};
