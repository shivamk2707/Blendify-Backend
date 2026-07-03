// backend/src/modules/notifications/notifications.routes.ts

import type { FastifyInstance } from 'fastify';
import { authenticate } from '../../middleware/auth.middleware';
import * as C from './notifications.controller';
import { listNotificationsJsonSchema, markReadJsonSchema, markAllReadJsonSchema } from './notifications.schema';

export default async function notificationsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);
  fastify.get('/', { schema: listNotificationsJsonSchema }, C.listNotifications);
  fastify.put('/:id/read', { schema: markReadJsonSchema }, C.markRead);
  fastify.put('/read-all', { schema: markAllReadJsonSchema }, C.markAllRead);
  fastify.delete('/:id', {}, C.deleteNotification);
}
