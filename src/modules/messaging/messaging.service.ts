// backend/src/modules/messaging/messaging.service.ts
// Messaging business logic — chat creation, message persistence, member management.

import { prisma } from '../../config/database';
import { cdnUrlOrNull } from '../../utils/mediaUrl';
import {
  NotFoundError,
  ForbiddenError,
  ConflictError,
  BusinessLogicError,
} from '../../utils/errors';
import { ok, err, type Result } from '../../utils/response';
import { buildPaginationMeta, buildCursorWhere } from '../../utils/pagination';
import type {
  CreateChatInput,
  UpdateChatInput,
  SendMessageInput,
  AddMembersInput,
  UpdateMemberRoleInput,
  ChatDto,
  MessageDto,
} from './messaging.schema';
import type { PaginatedResult } from '../../types/index';
import type { Chat, Message, ChatMember, User } from '@prisma/client';

// ── DTO mappers ───────────────────────────────────────────────────────────────

type ChatWithRelations = Chat & {
  members: (ChatMember & { user: User })[];
  messages: (Message & { sender: User })[];
};

const toChatDto = (
  chat: ChatWithRelations,
  viewerId: string,
  unreadCount = 0,
): ChatDto => {
  const lastMsg = chat.messages[0] ?? null;
  const viewerMember = chat.members.find((m) => m.userId === viewerId);

  return {
    id: chat.id,
    type: chat.type,
    name: chat.type === 'DM'
      ? (chat.members.find((m) => m.userId !== viewerId)?.user.displayName ?? null)
      : chat.name ?? null,
    avatarUrl: chat.type === 'DM'
      ? cdnUrlOrNull(chat.members.find((m) => m.userId !== viewerId)?.user.avatarKey ?? null)
      : cdnUrlOrNull(chat.avatarKey),
    members: chat.members.map((m) => ({
      userId: m.userId,
      username: m.user.username,
      displayName: m.user.displayName,
      avatarUrl: cdnUrlOrNull(m.user.avatarKey),
      role: m.role,
      joinedAt: m.joinedAt.toISOString(),
    })),
    lastMessage: lastMsg
      ? {
          id: lastMsg.id,
          content: lastMsg.content ?? null,
          type: lastMsg.type,
          senderId: lastMsg.senderId,
          createdAt: lastMsg.createdAt.toISOString(),
        }
      : null,
    unreadCount,
    isMuted: viewerMember?.mutedUntil
      ? viewerMember.mutedUntil > new Date()
      : false,
    createdAt: chat.createdAt.toISOString(),
  };
};

const toMessageDto = (
  message: Message & { sender: User; readBy: { userId: string }[] },
): MessageDto => ({
  id: message.id,
  chatId: message.chatId,
  senderId: message.senderId,
  senderUsername: message.sender.username,
  senderAvatarUrl: cdnUrlOrNull(message.sender.avatarKey),
  content: message.content ?? null,
  type: message.type,
  mediaUrl: message.mediaUrl ?? null,
  replyToId: message.replyToId ?? null,
  deliveredAt: message.deliveredAt?.toISOString() ?? null,
  readCount: message.readBy.length,
  createdAt: message.createdAt.toISOString(),
});

// ── Helpers ───────────────────────────────────────────────────────────────────

const assertMember = async (chatId: string, userId: string): Promise<ChatMember> => {
  const member = await prisma.chatMember.findFirst({
    where: { chatId, userId, leftAt: null },
  });
  if (!member) throw new ForbiddenError('You are not a member of this chat');
  return member;
};

// ── Service: chat CRUD ────────────────────────────────────────────────────────

export const listChats = async (
  userId: string,
  cursor: string | null,
  limit: number,
): Promise<Result<PaginatedResult<ChatDto>>> => {
  // Get all chat IDs where the user is an active member
  const memberships = await prisma.chatMember.findMany({
    where: { userId, leftAt: null },
    select: { chatId: true },
  });
  const chatIds = memberships.map((m) => m.chatId);

  const cursorClause = buildCursorWhere(cursor);

  const chats = await prisma.chat.findMany({
    where: { id: { in: chatIds } },
    include: {
      members: {
        where: { leftAt: null },
        include: { user: true },
        orderBy: { joinedAt: 'asc' },
      },
      messages: {
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' },
        take: 1,
        include: { sender: true },
      },
    },
    orderBy: { updatedAt: 'desc' },
    take: limit,
    ...cursorClause,
  });

  const items = chats.map((c) => toChatDto(c as ChatWithRelations, userId));
  const meta = buildPaginationMeta(items, limit, (item) => item.id);

  return ok({ items, ...meta });
};

export const createChat = async (
  creatorId: string,
  input: CreateChatInput,
): Promise<Result<ChatDto>> => {
  const allMemberIds = Array.from(new Set([creatorId, ...input.memberIds]));

  // For DM: enforce exactly 2 participants and prevent duplicates
  if (input.type === 'DM') {
    if (allMemberIds.length !== 2) {
      return err(new BusinessLogicError('A DM must have exactly 2 participants'));
    }
    const [a, b] = allMemberIds;
    // Check for existing DM between these two users
    const existing = await prisma.chat.findFirst({
      where: {
        type: 'DM',
        members: {
          every: { userId: { in: [a, b] } },
        },
      },
      include: {
        members: { include: { user: true } },
        messages: {
          where: { deletedAt: null },
          take: 1,
          include: { sender: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (existing) {
      return ok(toChatDto(existing as ChatWithRelations, creatorId));
    }
  }

  if (input.type === 'GROUP' && !input.name) {
    return err(new BusinessLogicError('Group chats require a name'));
  }

  // Verify all member users exist
  const users = await prisma.user.findMany({
    where: { id: { in: allMemberIds } },
    select: { id: true },
  });
  if (users.length !== allMemberIds.length) {
    return err(new NotFoundError('One or more users'));
  }

  const chat = await prisma.chat.create({
    data: {
      type: input.type,
      name: input.name ?? null,
      createdById: creatorId,
      members: {
        create: allMemberIds.map((uid) => ({
          userId: uid,
          role: uid === creatorId ? 'OWNER' : 'MEMBER',
        })),
      },
    },
    include: {
      members: { include: { user: true } },
      messages: {
        where: { deletedAt: null },
        take: 1,
        include: { sender: true },
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  return ok(toChatDto(chat as ChatWithRelations, creatorId));
};

export const getChatById = async (
  userId: string,
  chatId: string,
): Promise<Result<ChatDto>> => {
  await assertMember(chatId, userId);

  const chat = await prisma.chat.findFirst({
    where: { id: chatId },
    include: {
      members: {
        where: { leftAt: null },
        include: { user: true },
      },
      messages: {
        where: { deletedAt: null },
        take: 1,
        include: { sender: true },
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!chat) return err(new NotFoundError('Chat'));
  return ok(toChatDto(chat as ChatWithRelations, userId));
};

export const updateChat = async (
  userId: string,
  chatId: string,
  input: UpdateChatInput,
): Promise<Result<ChatDto>> => {
  const member = await assertMember(chatId, userId);

  if (member.role === 'MEMBER') {
    return err(new ForbiddenError('Only admins can update group info'));
  }

  const updated = await prisma.chat.update({
    where: { id: chatId },
    data: {
      ...(input.name && { name: input.name }),
      ...(input.avatarKey && { avatarKey: input.avatarKey }),
    },
    include: {
      members: { where: { leftAt: null }, include: { user: true } },
      messages: {
        where: { deletedAt: null },
        take: 1,
        include: { sender: true },
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  return ok(toChatDto(updated as ChatWithRelations, userId));
};

export const leaveOrDeleteChat = async (
  userId: string,
  chatId: string,
): Promise<Result<void>> => {
  const member = await assertMember(chatId, userId);

  if (member.role === 'OWNER') {
    // Owner deleting: soft-delete the chat
    await prisma.chat.update({
      where: { id: chatId },
      data: { deletedAt: new Date() },
    });
  } else {
    // Regular member leaving
    await prisma.chatMember.update({
      where: { id: member.id },
      data: { leftAt: new Date() },
    });
  }

  return ok(undefined);
};

// ── Service: messages ─────────────────────────────────────────────────────────

export const listMessages = async (
  userId: string,
  chatId: string,
  cursor: string | null,
  limit: number,
): Promise<Result<PaginatedResult<MessageDto>>> => {
  await assertMember(chatId, userId);

  const cursorClause = buildCursorWhere(cursor);

  const messages = await prisma.message.findMany({
    where: { chatId },
    include: {
      sender: true,
      readBy: { select: { userId: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
    ...cursorClause,
  });

  const items = messages.map((m) =>
    toMessageDto(m as Message & { sender: User; readBy: { userId: string }[] }),
  );
  const meta = buildPaginationMeta(items, limit, (item) => item.id);

  return ok({ items, ...meta });
};

export const sendMessage = async (
  senderId: string,
  chatId: string,
  input: SendMessageInput,
): Promise<Result<MessageDto>> => {
  await assertMember(chatId, senderId);

  const message = await prisma.message.create({
    data: {
      chatId,
      senderId,
      content: input.content ?? null,
      type: input.type,
      mediaUrl: input.mediaUrl ?? null,
      replyToId: input.replyToId ?? null,
    },
    include: {
      sender: true,
      readBy: { select: { userId: true } },
    },
  });

  // Update chat updatedAt so it sorts to top of list
  await prisma.chat.update({
    where: { id: chatId },
    data: { updatedAt: new Date() },
  });

  return ok(
    toMessageDto(message as Message & { sender: User; readBy: { userId: string }[] }),
  );
};

export const markMessageRead = async (
  userId: string,
  chatId: string,
  messageId: string,
): Promise<Result<void>> => {
  await assertMember(chatId, userId);

  await prisma.messageRead.upsert({
    where: { messageId_userId: { messageId, userId } },
    create: { messageId, userId },
    update: {},
  });

  return ok(undefined);
};

// ── Service: members ──────────────────────────────────────────────────────────

export const addMembers = async (
  requesterId: string,
  chatId: string,
  input: AddMembersInput,
): Promise<Result<void>> => {
  const requester = await assertMember(chatId, requesterId);

  if (requester.role === 'MEMBER') {
    return err(new ForbiddenError('Only admins can add members'));
  }

  const chat = await prisma.chat.findFirst({ where: { id: chatId } });
  if (!chat || chat.type !== 'GROUP') {
    return err(new BusinessLogicError('Cannot add members to a DM'));
  }

  await prisma.chatMember.createMany({
    data: input.userIds.map((uid) => ({
      chatId,
      userId: uid,
      role: 'MEMBER' as const,
    })),
    skipDuplicates: true,
  });

  return ok(undefined);
};

export const removeMember = async (
  requesterId: string,
  chatId: string,
  targetUserId: string,
): Promise<Result<void>> => {
  const requester = await assertMember(chatId, requesterId);

  if (requesterId !== targetUserId && requester.role === 'MEMBER') {
    return err(new ForbiddenError('Only admins can remove members'));
  }

  const target = await prisma.chatMember.findFirst({
    where: { chatId, userId: targetUserId, leftAt: null },
  });
  if (!target) return err(new NotFoundError('Chat member'));

  if (target.role === 'OWNER' && requesterId !== targetUserId) {
    return err(new ForbiddenError('Cannot remove the chat owner'));
  }

  await prisma.chatMember.update({
    where: { id: target.id },
    data: { leftAt: new Date() },
  });

  return ok(undefined);
};

export const updateMemberRole = async (
  requesterId: string,
  chatId: string,
  targetUserId: string,
  input: UpdateMemberRoleInput,
): Promise<Result<void>> => {
  const requester = await assertMember(chatId, requesterId);

  if (requester.role !== 'OWNER') {
    return err(new ForbiddenError('Only the chat owner can change roles'));
  }

  const target = await prisma.chatMember.findFirst({
    where: { chatId, userId: targetUserId, leftAt: null },
  });
  if (!target) return err(new NotFoundError('Chat member'));

  await prisma.chatMember.update({
    where: { id: target.id },
    data: { role: input.role },
  });

  return ok(undefined);
};

export const muteChat = async (
  userId: string,
  chatId: string,
  durationMinutes: number,
): Promise<Result<void>> => {
  const member = await assertMember(chatId, userId);

  const mutedUntil =
    durationMinutes === -1
      ? new Date('2099-12-31')
      : new Date(Date.now() + durationMinutes * 60 * 1000);

  await prisma.chatMember.update({
    where: { id: member.id },
    data: { mutedUntil },
  });

  return ok(undefined);
};

export const unmuteChat = async (userId: string, chatId: string): Promise<Result<void>> => {
  const member = await assertMember(chatId, userId);

  await prisma.chatMember.update({
    where: { id: member.id },
    data: { mutedUntil: null },
  });

  return ok(undefined);
};

// ── Service: used by WebSocket handlers ──────────────────────────────────────

/**
 * Persist a real-time message sent via WebSocket.
 * Returns the full DTO so the socket handler can broadcast it.
 */
export const persistWebSocketMessage = async (
  senderId: string,
  chatId: string,
  input: SendMessageInput,
): Promise<Result<MessageDto>> => {
  return sendMessage(senderId, chatId, input);
};

/**
 * Get all active member userIds for a chat.
 * Used by socket handlers to know which rooms/users to notify.
 */
export const getChatMemberIds = async (chatId: string): Promise<string[]> => {
  const members = await prisma.chatMember.findMany({
    where: { chatId, leftAt: null },
    select: { userId: true },
  });
  return members.map((m) => m.userId);
};
