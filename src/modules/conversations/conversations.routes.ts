// backend/src/modules/conversations/conversations.routes.ts
import type { FastifyInstance } from 'fastify';
import { authenticate } from '../../middleware/auth.middleware';
import * as C from './conversations.controller';
import {
  listConversationsJsonSchema,
  createConversationJsonSchema,
  listMessagesJsonSchema,
  sendMessageJsonSchema,
  markReadJsonSchema,
  deleteMessageJsonSchema,
} from './conversations.schema';

export default async function conversationsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // GET  /v1/conversations
  fastify.get('/', { schema: listConversationsJsonSchema }, C.listConversations);

  // POST /v1/conversations  (get or create DM)
  fastify.post('/', { schema: createConversationJsonSchema }, C.createConversation);

  // GET  /v1/conversations/:conversationId/messages
  fastify.get('/:conversationId/messages', { schema: listMessagesJsonSchema }, C.listMessages);

  // POST /v1/conversations/:conversationId/messages
  fastify.post('/:conversationId/messages', { schema: sendMessageJsonSchema }, C.sendMessage);

  // POST /v1/conversations/:conversationId/read
  fastify.post('/:conversationId/read', { schema: markReadJsonSchema }, C.markRead);

  // DELETE /v1/messages/:messageId
  // Note: Flutter calls DELETE /messages/:messageId (no conversation prefix)
}
