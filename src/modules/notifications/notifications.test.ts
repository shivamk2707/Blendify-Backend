// backend/src/modules/notifications/notifications.test.ts

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../config/database', () => ({
  prisma: {
    notification: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));

vi.mock('../../utils/mediaUrl', () => ({
  cdnUrlOrNull: (k: string | null) => k ? `https://cdn/${k}` : null,
}));

import { prisma } from '../../config/database';
import {
  listNotifications, markRead, markAllRead, deleteNotification,
} from './notifications.service';

const mockNotif = (id: string, userId: string, actorId = 'u2') => ({
  id, userId, type: 'POST_LIKE' as const, actorId,
  entityId: 'p1', entityType: 'post', message: 'Liked your post',
  isRead: false, deletedAt: null, createdAt: new Date(),
  actor: { id: actorId, username: 'bob', avatarKey: null, displayName: 'Bob', phone: '+1', phoneHash: 'h', bio: null, role: 'USER' as const, isPrivate: false, isVerified: false, isActive: true, followersCount: 0, followingCount: 0, postsCount: 0, lastSeenAt: null, deletedAt: null, createdAt: new Date(), updatedAt: new Date() },
});

describe('NotificationsService', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('listNotifications', () => {
    it('returns paginated notifications with actor info', async () => {
      vi.mocked(prisma.notification.findMany).mockResolvedValueOnce([
        mockNotif('n1', 'u1'), mockNotif('n2', 'u1'),
      ] as never);

      const result = await listNotifications('u1', null, 20);

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.items).toHaveLength(2);
      expect(result.data.items[0]?.actorUsername).toBe('bob');
    });
  });

  describe('markRead', () => {
    it('marks a notification as read', async () => {
      vi.mocked(prisma.notification.findFirst).mockResolvedValueOnce(mockNotif('n1', 'u1') as never);
      vi.mocked(prisma.notification.update).mockResolvedValueOnce({} as never);

      const result = await markRead('u1', 'n1');
      expect(result.ok).toBe(true);
      expect(prisma.notification.update).toHaveBeenCalledWith({
        where: { id: 'n1' },
        data: { isRead: true },
      });
    });

    it('returns ForbiddenError for another user notification', async () => {
      vi.mocked(prisma.notification.findFirst).mockResolvedValueOnce(
        mockNotif('n1', 'u2') as never, // belongs to u2
      );

      const result = await markRead('u1', 'n1');
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect((result.error as import('../../utils/errors').AppError).statusCode).toBe(403);
    });

    it('returns NotFoundError for non-existent notification', async () => {
      vi.mocked(prisma.notification.findFirst).mockResolvedValueOnce(null);
      const result = await markRead('u1', 'ghost-id');
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect((result.error as import('../../utils/errors').AppError).statusCode).toBe(404);
    });
  });

  describe('markAllRead', () => {
    it('marks all unread notifications as read', async () => {
      vi.mocked(prisma.notification.updateMany).mockResolvedValueOnce({ count: 5 });
      const result = await markAllRead('u1');
      expect(result.ok).toBe(true);
      expect(prisma.notification.updateMany).toHaveBeenCalledWith({
        where: { userId: 'u1', isRead: false },
        data: { isRead: true },
      });
    });
  });

  describe('deleteNotification', () => {
    it('soft-deletes own notification', async () => {
      vi.mocked(prisma.notification.findFirst).mockResolvedValueOnce(mockNotif('n1', 'u1') as never);
      vi.mocked(prisma.notification.update).mockResolvedValueOnce({} as never);

      const result = await deleteNotification('u1', 'n1');
      expect(result.ok).toBe(true);
    });
  });
});
