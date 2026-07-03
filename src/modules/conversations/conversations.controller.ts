// backend/src/modules/conversations/conversations.controller.ts
import type { FastifyRequest, FastifyReply } from 'fastify';
import * as Service from './conversations.service';
import {
  CreateConversationSchema,
  SendMessageSchema,
  MessageQuerySchema,
  ConversationIdParamSchema,
  MessageIdParamSchema,
} from './conversations.schema';
import { successResponse } from '../../utils/response';
import { ValidationError } from '../../utils/errors';

export const listConversations = async (
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> => {
  const result = await Service.listConversations(request.user.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse({ conversations: result.data }));
};

export const createConversation = async (
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> => {
  const parsed = CreateConversationSchema.safeParse(request.body);
  if (!parsed.success) throw new ValidationError('Invalid request', parsed.error.flatten().fieldErrors as Record<string, unknown>);

  const result = await Service.getOrCreateDm(request.user.id, parsed.data.participant_user_id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse({ conversation: result.data }));
};

export const listMessages = async (
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> => {
  const params = ConversationIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid conversation ID');

  const query = MessageQuerySchema.safeParse(request.query);
  const { limit, before } = query.success ? query.data : { limit: 30, before: undefined };

  const result = await Service.listMessages(request.user.id, params.data.conversationId, limit, before);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse({ messages: result.data }));
};

export const sendMessage = async (
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> => {
  const params = ConversationIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid conversation ID');

  const parsed = SendMessageSchema.safeParse(request.body);
  if (!parsed.success) throw new ValidationError('Invalid message', parsed.error.flatten().fieldErrors as Record<string, unknown>);

  const result = await Service.sendMessage(request.user.id, params.data.conversationId, parsed.data);
  if (!result.ok) throw result.error;
  return reply.status(201).send(successResponse({ message: result.data }));
};

export const markRead = async (
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> => {
  const params = ConversationIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid conversation ID');

  const result = await Service.markRead(request.user.id, params.data.conversationId);
  if (!result.ok) throw result.error;
  return reply.status(204).send();
};

export const deleteMessage = async (
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> => {
  const params = MessageIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid message ID');

  const result = await Service.softDeleteMessage(request.user.id, params.data.messageId);
  if (!result.ok) throw result.error;
  return reply.status(204).send();
};
