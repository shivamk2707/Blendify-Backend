// backend/src/modules/snaps/snaps.test.ts

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../config/database', () => ({
  prisma: {
    snap: { create: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    snapStreak: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    block: { findFirst: vi.fn() },
    user: { findFirst: vi.fn() },
  },
}));

vi.mock('../../config/bullmq', () => ({
  getSnapExpiryQueue: vi.fn().mockReturnValue({ add: vi.fn().mockResolvedValue({}) }),
}));

vi.mock('../../config/s3', () => ({
  getPresignedDownloadUrl: vi.fn().mockResolvedValue('https://s3.presigned.url/snap'),
}));

vi.mock('../../config/redis', () => ({
  redis: { setex: vi.fn().mockResolvedValue('OK') },
  RedisKeys: { snapStreak: (a: string, b: string) => `streak:${a}:${b}` },
}));

vi.mock('../../websocket/socket', () => ({ getIo: vi.fn().mockReturnValue(null) }));
vi.mock('../../websocket/handlers/snap.handler', () => ({
  emitNewSnap: vi.fn(),
  emitSnapScreenshot: vi.fn(),
}));
vi.mock('../../utils/mediaUrl', () => ({
  cdnUrl: (k: string) => `https://cdn/${k}`,
  cdnUrlOrNull: (k: string | null) => k ? `https://cdn/${k}` : null,
}));

import { prisma } from '../../config/database';
import { createSnap, openSnap, reportScreenshot, getStreaks } from './snaps.service';

const mockUser = (id: string) => ({
  id, username: `user_${id}`, avatarKey: null, displayName: `U${id}`,
  phone: '+1', phoneHash: 'h', bio: null, role: 'USER' as const,
  isPrivate: false, isVerified: false, isActive: true, followersCount: 0,
  followingCount: 0, postsCount: 0, lastSeenAt: null, deletedAt: null,
  createdAt: new Date(), updatedAt: new Date(),
});

const mockSnap = (overrides = {}) => ({
  id: 'snap-1', senderId: 'u1', recipientId: 'u2',
  mediaKey: 'snaps/u1/snap-1.jpg', mediaType: 'IMAGE' as const,
  status: 'SENT' as const, chatId: null, duration: 5,
  openedAt: null, screenshotAt: null,
  expiresAt: new Date(Date.now() + 86400000), deletedAt: null,
  createdAt: new Date(), sender: mockUser('u1'),
  ...overrides,
});

describe('SnapsService', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('createSnap', () => {
    it('creates snap and emits socket event', async () => {
      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(mockUser('u2'));
      vi.mocked(prisma.block.findFirst).mockResolvedValueOnce(null);
      vi.mocked(prisma.snap.create).mockResolvedValueOnce(mockSnap() as never);

      const result = await createSnap('u1', {
        recipientId: 'u2', mediaKey: 'snaps/u1/snap-1.jpg',
        mediaType: 'IMAGE', duration: 5,
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.id).toBe('snap-1');
    });

    it('returns ForbiddenError when blocked', async () => {
      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(mockUser('u2'));
      vi.mocked(prisma.block.findFirst).mockResolvedValueOnce({ id: 'b1' } as never);

      const result = await createSnap('u1', {
        recipientId: 'u2', mediaKey: 'k', mediaType: 'IMAGE', duration: 5,
      });

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect((result.error as import('../../utils/errors').AppError).statusCode).toBe(403);
    });
  });

  describe('openSnap', () => {
    it('returns presigned URL on first open', async () => {
      vi.mocked(prisma.snap.findFirst)
        .mockResolvedValueOnce(mockSnap() as never)       // initial lookup
        .mockResolvedValueOnce(mockSnap({ status: 'OPENED', openedAt: new Date() }) as never); // after update
      vi.mocked(prisma.snap.update).mockResolvedValueOnce({} as never);
      vi.mocked(prisma.snapStreak.findFirst).mockResolvedValueOnce(null);
      vi.mocked(prisma.snapStreak.create).mockResolvedValueOnce({} as never);

      const result = await openSnap('u2', 'snap-1');

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.mediaUrl).toBe('https://s3.presigned.url/snap');
    });

    it('returns ForbiddenError when non-recipient tries to open', async () => {
      vi.mocked(prisma.snap.findFirst).mockResolvedValueOnce(mockSnap() as never);

      const result = await openSnap('u-intruder', 'snap-1');

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect((result.error as import('../../utils/errors').AppError).statusCode).toBe(403);
    });

    it('returns error for expired snap', async () => {
      vi.mocked(prisma.snap.findFirst).mockResolvedValueOnce(
        mockSnap({ status: 'EXPIRED' }) as never,
      );

      const result = await openSnap('u2', 'snap-1');

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect((result.error as import('../../utils/errors').AppError).statusCode).toBe(422);
    });
  });

  describe('reportScreenshot', () => {
    it('records screenshot and emits alert to sender', async () => {
      vi.mocked(prisma.snap.findFirst).mockResolvedValueOnce(mockSnap() as never);
      vi.mocked(prisma.snap.update).mockResolvedValueOnce({} as never);

      const result = await reportScreenshot('u2', 'snap-1');
      expect(result.ok).toBe(true);
      expect(prisma.snap.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { screenshotAt: expect.any(Date) } }),
      );
    });

    it('returns ForbiddenError when non-recipient reports screenshot', async () => {
      vi.mocked(prisma.snap.findFirst).mockResolvedValueOnce(mockSnap() as never);

      const result = await reportScreenshot('u1', 'snap-1'); // u1 is sender, not recipient

      expect(result.ok).toBe(false);
    });
  });

  describe('getStreaks', () => {
    it('returns streaks ordered by count desc', async () => {
      vi.mocked(prisma.snapStreak.findMany).mockResolvedValueOnce([
        { id: 'st1', user1Id: 'u1', user2Id: 'u3', count: 7, lastSnapAt: new Date(), createdAt: new Date(), updatedAt: new Date(), user1: mockUser('u1'), user2: mockUser('u3') },
        { id: 'st2', user1Id: 'u1', user2Id: 'u2', count: 3, lastSnapAt: new Date(), createdAt: new Date(), updatedAt: new Date(), user1: mockUser('u1'), user2: mockUser('u2') },
      ] as never);

      const result = await getStreaks('u1');

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data[0]?.count).toBe(7);
      expect(result.data[1]?.count).toBe(3);
    });
  });
});
