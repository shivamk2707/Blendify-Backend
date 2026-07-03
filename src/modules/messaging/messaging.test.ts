// backend/src/modules/messaging/messaging.test.ts
// Unit tests for messaging service.

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../config/database', () => ({
  prisma: {
    chatMember: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      createMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      upsert: vi.fn(),
    },
    chat: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    message: {
      findMany: vi.fn(),
      create: vi.fn(),
    },
    messageRead: {
      upsert: vi.fn(),
    },
    user: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock('../../utils/mediaUrl', () => ({ cdnUrlOrNull: vi.fn().mockReturnValue(null) }));

import { prisma } from '../../config/database';
import {
  createChat,
  listChats,
  sendMessage,
  addMembers,
  muteChat,
} from './messaging.service';

const mockUser = (id: string) => ({
  id,
  username: `user_${id}`,
  displayName: `User ${id}`,
  avatarKey: null,
  phone: '+1555',
  phoneHash: 'hash',
  bio: null,
  role: 'USER' as const,
  isPrivate: false,
  isVerified: false,
  isActive: true,
  followersCount: 0,
  followingCount: 0,
  postsCount: 0,
  lastSeenAt: null,
  deletedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
});

const mockMember = (chatId: string, userId: string, role = 'MEMBER') => ({
  id: `cm-${chatId}-${userId}`,
  chatId,
  userId,
  role,
  mutedUntil: null,
  joinedAt: new Date(),
  leftAt: null,
});

const mockChat = (id: string, members: ReturnType<typeof mockMember>[]) => ({
  id,
  type: 'GROUP' as const,
  name: 'Test Group',
  avatarKey: null,
  createdById: members[0]?.userId ?? 'u1',
  deletedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  members: members.map((m) => ({ ...m, user: mockUser(m.userId) })),
  messages: [],
});

describe('MessagingService', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('createChat', () => {
    it('creates a DM chat when none exists', async () => {
      vi.mocked(prisma.chat.findFirst).mockResolvedValueOnce(null); // no existing DM
      vi.mocked(prisma.user.findMany).mockResolvedValueOnce([
        { id: 'u1' } as ReturnType<typeof mockUser>,
        { id: 'u2' } as ReturnType<typeof mockUser>,
      ]);
      const created = mockChat('chat-1', [
        mockMember('chat-1', 'u1', 'OWNER'),
        mockMember('chat-1', 'u2', 'MEMBER'),
      ]);
      (created as typeof created & { type: 'DM' }).type = 'DM';
      vi.mocked(prisma.chat.create).mockResolvedValueOnce(created as never);

      const result = await createChat('u1', { type: 'DM', memberIds: ['u2'] });

      expect(result.ok).toBe(true);
      expect(prisma.chat.create).toHaveBeenCalledOnce();
    });

    it('returns existing DM instead of creating duplicate', async () => {
      const existing = mockChat('existing-dm', [
        mockMember('existing-dm', 'u1', 'OWNER'),
        mockMember('existing-dm', 'u2', 'MEMBER'),
      ]);
      (existing as typeof existing & { type: 'DM' }).type = 'DM';
      vi.mocked(prisma.chat.findFirst).mockResolvedValueOnce(existing as never);

      const result = await createChat('u1', { type: 'DM', memberIds: ['u2'] });

      expect(result.ok).toBe(true);
      expect(prisma.chat.create).not.toHaveBeenCalled();
    });

    it('requires a name for GROUP chats', async () => {
      const result = await createChat('u1', { type: 'GROUP', memberIds: ['u2', 'u3'] });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.statusCode).toBe(422);
    });
  });

  describe('listChats', () => {
    it('returns chats sorted by last activity', async () => {
      vi.mocked(prisma.chatMember.findMany).mockResolvedValueOnce([
        { chatId: 'chat-1' } as never,
      ]);
      vi.mocked(prisma.chat.findMany).mockResolvedValueOnce([
        mockChat('chat-1', [mockMember('chat-1', 'u1', 'OWNER')]) as never,
      ]);

      const result = await listChats('u1', null, 20);

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.items).toHaveLength(1);
    });
  });

  describe('sendMessage', () => {
    it('persists a text message and updates chat timestamp', async () => {
      vi.mocked(prisma.chatMember.findFirst).mockResolvedValueOnce(
        mockMember('chat-1', 'u1') as never,
      );
      const msg = {
        id: 'msg-1',
        chatId: 'chat-1',
        senderId: 'u1',
        content: 'Hello',
        type: 'TEXT',
        mediaUrl: null,
        replyToId: null,
        deliveredAt: null,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        sender: mockUser('u1'),
        readBy: [],
      };
      vi.mocked(prisma.message.create).mockResolvedValueOnce(msg as never);
      vi.mocked(prisma.chat.update).mockResolvedValueOnce({} as never);

      const result = await sendMessage('u1', 'chat-1', {
        content: 'Hello',
        type: 'TEXT',
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.content).toBe('Hello');
      expect(prisma.chat.update).toHaveBeenCalledOnce();
    });

    it('returns ForbiddenError when sender is not a member', async () => {
      vi.mocked(prisma.chatMember.findFirst).mockResolvedValueOnce(null);

      await expect(
        sendMessage('outsider', 'chat-1', { content: 'Hi', type: 'TEXT' }),
      ).rejects.toMatchObject({ statusCode: 403 });
    });
  });

  describe('addMembers', () => {
    it('allows admin to add members to group', async () => {
      vi.mocked(prisma.chatMember.findFirst).mockResolvedValueOnce(
        mockMember('chat-1', 'u1', 'ADMIN') as never,
      );
      vi.mocked(prisma.chat.findFirst).mockResolvedValueOnce(
        mockChat('chat-1', []) as never,
      );
      vi.mocked(prisma.chatMember.createMany).mockResolvedValueOnce({ count: 2 });

      const result = await addMembers('u1', 'chat-1', { userIds: ['u3', 'u4'] });

      expect(result.ok).toBe(true);
    });

    it('blocks MEMBER from adding others', async () => {
      vi.mocked(prisma.chatMember.findFirst).mockResolvedValueOnce(
        mockMember('chat-1', 'u2', 'MEMBER') as never,
      );

      const result = await addMembers('u2', 'chat-1', { userIds: ['u5'] });

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.statusCode).toBe(403);
    });
  });

  describe('muteChat', () => {
    it('sets mutedUntil for specified duration', async () => {
      vi.mocked(prisma.chatMember.findFirst).mockResolvedValueOnce(
        mockMember('chat-1', 'u1') as never,
      );
      vi.mocked(prisma.chatMember.update).mockResolvedValueOnce({} as never);

      const result = await muteChat('u1', 'chat-1', 60);

      expect(result.ok).toBe(true);
      expect(prisma.chatMember.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ mutedUntil: expect.any(Date) }),
        }),
      );
    });
  });
});
