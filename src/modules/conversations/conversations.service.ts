// backend/src/modules/conversations/conversations.service.ts
import { prisma } from '../../config/database';
import { cdnUrlOrNull } from '../../utils/mediaUrl';
import { NotFoundError, ForbiddenError, ValidationError } from '../../utils/errors';
import { ok, err, type Result } from '../../utils/response';
import type { SendMessageInput } from './conversations.schema';

// ── DTOs ──────────────────────────────────────────────────────────────────────

const toParticipant = (member: {
  user: {
    id: string;
    displayName: string;
    avatarKey: string | null;
    lastSeenAt: Date | null;
  };
}) => ({
  user_id: member.user.id,
  display_name: member.user.displayName,
  avatar_url: cdnUrlOrNull(member.user.avatarKey),
  is_online: member.user.lastSeenAt
    ? Date.now() - member.user.lastSeenAt.getTime() < 5 * 60 * 1000
    : false,
  last_seen_at: member.user.lastSeenAt?.toISOString() ?? null,
});

const toMessage = (
  msg: {
    id: string;
    chatId: string;
    senderId: string;
    content: string | null;
    type: string;
    mediaUrl: string | null;
    replyToId: string | null;
    deliveredAt: Date | null;
    deletedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  },
  myUserId: string,
) => ({
  id: msg.id,
  conversation_id: msg.chatId,
  sender_id: msg.senderId,
  text: msg.deletedAt ? null : msg.content,
  type: msg.deletedAt ? 'deleted' : msg.type.toLowerCase(),
  status: msg.deliveredAt ? 'delivered' : 'sent',
  media_url: msg.mediaUrl,
  media_thumbnail_url: null,
  media_duration_seconds: null,
  reply_to_message_id: msg.replyToId,
  created_at: msg.createdAt.toISOString(),
  edited_at: msg.updatedAt > msg.createdAt && !msg.deletedAt
    ? msg.updatedAt.toISOString()
    : null,
});

const toConversation = (
  chat: {
    id: string;
    type: string;
    name: string | null;
    avatarKey: string | null;
    members: {
      mutedUntil: Date | null;
      user: {
        id: string;
        displayName: string;
        avatarKey: string | null;
        lastSeenAt: Date | null;
      };
    }[];
    messages: {
      id: string;
      chatId: string;
      senderId: string;
      content: string | null;
      type: string;
      mediaUrl: string | null;
      replyToId: string | null;
      deliveredAt: Date | null;
      deletedAt: Date | null;
      createdAt: Date;
      updatedAt: Date;
    }[];
    _count: { messages: number };
  },
  myUserId: string,
  unreadCount: number,
) => {
  const lastMsg = chat.messages[0] ?? null;
  const myMember = chat.members.find((m) => m.user.id === myUserId);

  return {
    id: chat.id,
    is_group: chat.type === 'GROUP',
    group_name: chat.type === 'GROUP' ? chat.name : null,
    group_avatar_url: chat.type === 'GROUP' ? cdnUrlOrNull(chat.avatarKey) : null,
    participants: chat.members.map(toParticipant),
    last_message_text: lastMsg?.deletedAt ? 'Message deleted' : (lastMsg?.content ?? null),
    last_message_at: lastMsg?.createdAt.toISOString() ?? null,
    last_message_sender_id: lastMsg?.senderId ?? null,
    unread_count: unreadCount,
    is_muted: myMember?.mutedUntil ? myMember.mutedUntil > new Date() : false,
    is_archived: false,
  };
};

// ── Service functions ─────────────────────────────────────────────────────────

export const listConversations = async (userId: string): Promise<Result<unknown[]>> => {
  const memberships = await prisma.chatMember.findMany({
    where: { userId, leftAt: null },
    include: {
      chat: {
        include: {
          members: {
            where: { leftAt: null },
            include: {
              user: { select: { id: true, displayName: true, avatarKey: true, lastSeenAt: true } },
            },
          },
          messages: {
            where: { deletedAt: null },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
          _count: { select: { messages: true } },
        },
      },
    },
    orderBy: { chat: { updatedAt: 'desc' } },
  });

  // Calculate unread counts per chat
  const unreadCounts = await Promise.all(
    memberships.map(async (m) => {
      const reads = await prisma.messageRead.findMany({
        where: { userId, message: { chatId: m.chatId } },
        select: { messageId: true },
      });
      const readIds = new Set(reads.map((r) => r.messageId));
      const total = await prisma.message.count({
        where: {
          chatId: m.chatId,
          senderId: { not: userId },
          deletedAt: null,
          id: { notIn: Array.from(readIds) },
        },
      });
      return total;
    }),
  );

  const conversations = memberships.map((m, i) =>
    toConversation(m.chat, userId, unreadCounts[i]),
  );

  return ok(conversations);
};

export const getOrCreateDm = async (
  myUserId: string,
  otherUserId: string,
): Promise<Result<unknown>> => {
  if (myUserId === otherUserId) {
    return err(new ValidationError('Cannot create conversation with yourself') as Error);
  }

  const other = await prisma.user.findFirst({ where: { id: otherUserId } });
  if (!other) return err(new NotFoundError('User') as Error);

  // Check for existing DM between the two users
  const existing = await prisma.chat.findFirst({
    where: {
      type: 'DM',
      deletedAt: null,
      members: {
        every: { userId: { in: [myUserId, otherUserId] }, leftAt: null },
      },
      AND: [
        { members: { some: { userId: myUserId } } },
        { members: { some: { userId: otherUserId } } },
      ],
    },
    include: {
      members: {
        where: { leftAt: null },
        include: {
          user: { select: { id: true, displayName: true, avatarKey: true, lastSeenAt: true } },
        },
      },
      messages: { orderBy: { createdAt: 'desc' }, take: 1 },
      _count: { select: { messages: true } },
    },
  });

  if (existing) {
    return ok(toConversation(existing, myUserId, 0));
  }

  // Create new DM
  const chat = await prisma.chat.create({
    data: {
      type: 'DM',
      createdById: myUserId,
      members: {
        create: [
          { userId: myUserId },
          { userId: otherUserId },
        ],
      },
    },
    include: {
      members: {
        include: {
          user: { select: { id: true, displayName: true, avatarKey: true, lastSeenAt: true } },
        },
      },
      messages: { orderBy: { createdAt: 'desc' }, take: 1 },
      _count: { select: { messages: true } },
    },
  });

  return ok(toConversation(chat, myUserId, 0));
};

export const listMessages = async (
  userId: string,
  conversationId: string,
  limit: number,
  beforeMessageId?: string,
): Promise<Result<unknown[]>> => {
  // Verify membership
  const member = await prisma.chatMember.findFirst({
    where: { chatId: conversationId, userId, leftAt: null },
  });
  if (!member) return err(new ForbiddenError() as Error);

  const messages = await prisma.message.findMany({
    where: {
      chatId: conversationId,
      ...(beforeMessageId ? { createdAt: { lt: (await prisma.message.findUnique({ where: { id: beforeMessageId } }))?.createdAt } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  return ok(messages.map((m) => toMessage(m, userId)));
};

export const sendMessage = async (
  userId: string,
  conversationId: string,
  input: SendMessageInput,
): Promise<Result<unknown>> => {
  const member = await prisma.chatMember.findFirst({
    where: { chatId: conversationId, userId, leftAt: null },
  });
  if (!member) return err(new ForbiddenError() as Error);

  const message = await prisma.message.create({
    data: {
      chatId: conversationId,
      senderId: userId,
      content: input.text ?? null,
      type: input.type.toUpperCase() as any,
      mediaUrl: input.media_url ?? null,
      replyToId: input.reply_to_message_id ?? null,
    },
  });

  // Touch chat updatedAt for conversation list ordering
  await prisma.chat.update({
    where: { id: conversationId },
    data: { updatedAt: new Date() },
  });

  return ok(toMessage(message, userId));
};

export const markRead = async (
  userId: string,
  conversationId: string,
): Promise<Result<void>> => {
  const member = await prisma.chatMember.findFirst({
    where: { chatId: conversationId, userId, leftAt: null },
  });
  if (!member) return err(new ForbiddenError() as Error);

  const unreadMessages = await prisma.message.findMany({
    where: {
      chatId: conversationId,
      senderId: { not: userId },
      deletedAt: null,
      readBy: { none: { userId } },
    },
    select: { id: true },
  });

  if (unreadMessages.length > 0) {
    await prisma.messageRead.createMany({
      data: unreadMessages.map((m) => ({ messageId: m.id, userId })),
      skipDuplicates: true,
    });
  }

  return ok(undefined);
};

export const softDeleteMessage = async (
  userId: string,
  messageId: string,
): Promise<Result<void>> => {
  const message = await prisma.message.findUnique({ where: { id: messageId } });
  if (!message) return err(new NotFoundError('Message') as Error);
  if (message.senderId !== userId) return err(new ForbiddenError() as Error);

  await prisma.message.update({
    where: { id: messageId },
    data: { deletedAt: new Date() },
  });

  return ok(undefined);
};
