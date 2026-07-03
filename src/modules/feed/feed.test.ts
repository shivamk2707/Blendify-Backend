// backend/src/modules/feed/feed.test.ts

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../config/database', () => ({
  prisma: {
    follow: { findMany: vi.fn() },
    post: { findMany: vi.fn() },
    postLike: { findMany: vi.fn() },
    postSave: { findMany: vi.fn() },
  },
}));

vi.mock('../../config/redis', () => ({
  redis: {
    get: vi.fn().mockResolvedValue(null),
    setex: vi.fn().mockResolvedValue('OK'),
    del: vi.fn().mockResolvedValue(1),
  },
}));

vi.mock('../../utils/mediaUrl', () => ({
  cdnUrl: (k: string) => `https://cdn/${k}`,
  cdnUrlOrNull: (k: string | null) => k ? `https://cdn/${k}` : null,
}));

import { prisma } from '../../config/database';
import { redis } from '../../config/redis';
import { getFeed, getReelsFeed, invalidateFeedCache } from './feed.service';

const mockUser = (id: string) => ({
  id, username: `u${id}`, displayName: `U${id}`, avatarKey: null,
  phone: '+1', phoneHash: 'h', bio: null, role: 'USER' as const,
  isPrivate: false, isVerified: false, isActive: true,
  followersCount: 0, followingCount: 0, postsCount: 0,
  lastSeenAt: null, deletedAt: null, createdAt: new Date(), updatedAt: new Date(),
});

const mockPost = (id: string, authorId: string) => ({
  id, authorId, type: 'IMAGE' as const, caption: null, audience: 'PUBLIC' as const,
  mediaKeys: ['img.jpg'], thumbnailKey: null, likesCount: 0, commentsCount: 0,
  savesCount: 0, viewsCount: 0, duration: null, isArchived: false,
  deletedAt: null, createdAt: new Date(), updatedAt: new Date(),
  author: mockUser(authorId), hashtags: [],
});

describe('FeedService', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('getFeed', () => {
    it('builds feed from DB on cache miss and caches result', async () => {
      vi.mocked(redis.get).mockResolvedValueOnce(null); // cache miss
      vi.mocked(prisma.follow.findMany).mockResolvedValueOnce([
        { followeeId: 'u2' } as never,
      ]);
      vi.mocked(prisma.post.findMany)
        .mockResolvedValueOnce([{ id: 'p1', createdAt: new Date() }, { id: 'p2', createdAt: new Date() }] as never) // for buildFeedFromDb
        .mockResolvedValueOnce([mockPost('p1', 'u2'), mockPost('p2', 'u1')] as never); // for page fetch
      vi.mocked(prisma.postLike.findMany).mockResolvedValueOnce([]);
      vi.mocked(prisma.postSave.findMany).mockResolvedValueOnce([]);

      const result = await getFeed('u1', null, 20);

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.items).toHaveLength(2);
      expect(redis.setex).toHaveBeenCalledOnce(); // cached
    });

    it('uses cached post IDs on cache hit', async () => {
      vi.mocked(redis.get).mockResolvedValueOnce(JSON.stringify(['p1', 'p2']));
      vi.mocked(prisma.post.findMany).mockResolvedValueOnce([
        mockPost('p1', 'u2'), mockPost('p2', 'u1'),
      ] as never);
      vi.mocked(prisma.postLike.findMany).mockResolvedValueOnce([]);
      vi.mocked(prisma.postSave.findMany).mockResolvedValueOnce([]);

      const result = await getFeed('u1', null, 20);

      expect(result.ok).toBe(true);
      // follow.findMany should NOT be called when cache is warm
      expect(prisma.follow.findMany).not.toHaveBeenCalled();
    });

    it('returns empty feed when user follows no one and has no posts', async () => {
      vi.mocked(redis.get).mockResolvedValueOnce(null);
      vi.mocked(prisma.follow.findMany).mockResolvedValueOnce([]);
      vi.mocked(prisma.post.findMany).mockResolvedValueOnce([] as never);

      const result = await getFeed('u1', null, 20);

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.items).toHaveLength(0);
      expect(result.data.hasMore).toBe(false);
    });
  });

  describe('getReelsFeed', () => {
    it('returns only REEL type posts', async () => {
      vi.mocked(prisma.follow.findMany).mockResolvedValueOnce([{ followeeId: 'u2' } as never]);
      vi.mocked(prisma.post.findMany).mockResolvedValueOnce([
        { ...mockPost('r1', 'u2'), type: 'REEL' as const },
      ] as never);
      vi.mocked(prisma.postLike.findMany).mockResolvedValueOnce([]);
      vi.mocked(prisma.postSave.findMany).mockResolvedValueOnce([]);

      const result = await getReelsFeed('u1', null, 20);

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.items[0]?.type).toBe('REEL');
    });
  });

  describe('invalidateFeedCache', () => {
    it('deletes the feed cache key', async () => {
      await invalidateFeedCache('u1');
      expect(redis.del).toHaveBeenCalledWith('feed:u1');
    });
  });
});
