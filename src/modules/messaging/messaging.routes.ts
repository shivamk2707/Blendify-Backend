// backend/src/modules/messaging/messaging.routes.ts

import type { FastifyInstance } from 'fastify';
import { authenticate } from '../../middleware/auth.middleware';
import * as C from './messaging.controller';
import {
  listChatsJsonSchema,
  createChatJsonSchema,
  getChatJsonSchema,
  listMessagesJsonSchema,
  sendMessageJsonSchema,
} from './messaging.schema';

export default async function messagingRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // ── Chats ──────────────────────────────────────────────────────────────────
  fastify.get('/', { schema: listChatsJsonSchema }, C.listChats);
  fastify.post('/', { schema: createChatJsonSchema }, C.createChat);
  fastify.get('/:id', { schema: getChatJsonSchema }, C.getChatById);
  fastify.put('/:id', {}, C.updateChat);
  fastify.delete('/:id', {}, C.leaveOrDeleteChat);

  // ── Messages ───────────────────────────────────────────────────────────────
  fastify.get('/:id/messages', { schema: listMessagesJsonSchema }, C.listMessages);
  fastify.post('/:id/messages', { schema: sendMessageJsonSchema }, C.sendMessage);

  // ── Members ────────────────────────────────────────────────────────────────
  fastify.post('/:id/members', {}, C.addMembers);
  fastify.delete('/:id/members/:userId', {}, C.removeMember);
  fastify.put('/:id/members/:userId/role', {}, C.updateMemberRole);

  // ── Mute ───────────────────────────────────────────────────────────────────
  fastify.post('/:id/mute', {}, C.muteChat);
  fastify.delete('/:id/mute', {}, C.unmuteChat);
}
