// backend/src/modules/messaging/messaging.controller.ts
// Messaging route handlers — parse request, call service, format response.

import type { FastifyRequest, FastifyReply } from 'fastify';
import * as MessagingService from './messaging.service';
import {
  CreateChatSchema,
  UpdateChatSchema,
  ChatIdParamSchema,
  SendMessageSchema,
  MessageIdParamSchema,
  AddMembersSchema,
  UpdateMemberRoleSchema,
  MuteSchema,
} from './messaging.schema';
import { successResponse } from '../../utils/response';
import { ValidationError } from '../../utils/errors';
import { parsePaginationParams } from '../../utils/pagination';

// ── Chats ─────────────────────────────────────────────────────────────────────

export const listChats = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const { cursor, limit } = parsePaginationParams(request.query as Record<string, string>);
  const result = await MessagingService.listChats(request.user.id, cursor, limit);
  if (!result.ok) throw result.error;
  const { items, nextCursor, hasMore } = result.data;
  return reply.status(200).send(successResponse(items, { cursor: null, nextCursor, hasMore }));
};

export const createChat = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const parsed = CreateChatSchema.safeParse(request.body);
  if (!parsed.success) throw new ValidationError('Invalid chat data', parsed.error.flatten().fieldErrors as Record<string, unknown>);
  const result = await MessagingService.createChat(request.user.id, parsed.data);
  if (!result.ok) throw result.error;
  return reply.status(201).send(successResponse(result.data));
};

export const getChatById = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = ChatIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid chat ID');
  const result = await MessagingService.getChatById(request.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse(result.data));
};

export const updateChat = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = ChatIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid chat ID');
  const parsed = UpdateChatSchema.safeParse(request.body);
  if (!parsed.success) throw new ValidationError('Invalid update data', parsed.error.flatten().fieldErrors as Record<string, unknown>);
  const result = await MessagingService.updateChat(request.user.id, params.data.id, parsed.data);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse(result.data));
};

export const leaveOrDeleteChat = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = ChatIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid chat ID');
  const result = await MessagingService.leaveOrDeleteChat(request.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(204).send();
};

// ── Messages ──────────────────────────────────────────────────────────────────

export const listMessages = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = ChatIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid chat ID');
  const { cursor, limit } = parsePaginationParams(request.query as Record<string, string>);
  const result = await MessagingService.listMessages(request.user.id, params.data.id, cursor, limit);
  if (!result.ok) throw result.error;
  const { items, nextCursor, hasMore } = result.data;
  return reply.status(200).send(successResponse(items, { cursor: null, nextCursor, hasMore }));
};

export const sendMessage = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = ChatIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid chat ID');
  const parsed = SendMessageSchema.safeParse(request.body);
  if (!parsed.success) throw new ValidationError('Invalid message data', parsed.error.flatten().fieldErrors as Record<string, unknown>);
  const result = await MessagingService.sendMessage(request.user.id, params.data.id, parsed.data);
  if (!result.ok) throw result.error;
  return reply.status(201).send(successResponse(result.data));
};

// ── Members ───────────────────────────────────────────────────────────────────

export const addMembers = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = ChatIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid chat ID');
  const parsed = AddMembersSchema.safeParse(request.body);
  if (!parsed.success) throw new ValidationError('Invalid members data', parsed.error.flatten().fieldErrors as Record<string, unknown>);
  const result = await MessagingService.addMembers(request.user.id, params.data.id, parsed.data);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse({ message: 'Members added' }));
};

export const removeMember = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = z_chatAndUserParams(request.params);
  const result = await MessagingService.removeMember(request.user.id, params.chatId, params.userId);
  if (!result.ok) throw result.error;
  return reply.status(204).send();
};

export const updateMemberRole = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = z_chatAndUserParams(request.params);
  const parsed = UpdateMemberRoleSchema.safeParse(request.body);
  if (!parsed.success) throw new ValidationError('Invalid role');
  const result = await MessagingService.updateMemberRole(request.user.id, params.chatId, params.userId, parsed.data);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse({ message: 'Role updated' }));
};

export const muteChat = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = ChatIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid chat ID');
  const parsed = MuteSchema.safeParse(request.body);
  if (!parsed.success) throw new ValidationError('Invalid mute duration');
  const result = await MessagingService.muteChat(request.user.id, params.data.id, parsed.data.durationMinutes);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse({ message: 'Chat muted' }));
};

export const unmuteChat = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = ChatIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid chat ID');
  const result = await MessagingService.unmuteChat(request.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(204).send();
};

// ── Helper: parse combined chat + user params ─────────────────────────────────

const z_chatAndUserParams = (raw: unknown): { chatId: string; userId: string } => {
  const p = raw as { id?: string; userId?: string };
  if (!p.id || !p.userId) throw new ValidationError('Invalid parameters');
  return { chatId: p.id, userId: p.userId };
};
