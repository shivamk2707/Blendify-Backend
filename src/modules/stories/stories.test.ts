// backend/src/modules/stories/stories.test.ts

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../config/database', () => ({
  prisma: {
    story: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    storyView: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
    closeFriend: { findFirst: vi.fn() },
    follow: { findMany: vi.fn() },
    highlight: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), update: vi.fn(), delete: vi.fn() },
    highlightStory: { createMany: vi.fn(), deleteMany: vi.fn() },
    user: { findFirst: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock('../../config/bullmq', () => ({
  getStoryExpiryQueue: vi.fn().mockReturnValue({ add: vi.fn().mockResolvedValue({}) }),
}));

vi.mock('../../utils/mediaUrl', () => ({
  cdnUrl: (key: string) => `https://cdn.blendify.app/${key}`,
  cdnUrlOrNull: (key: string | null) => key ? `https://cdn.blendify.app/${key}` : null,
}));

import { prisma } from '../../config/database';
import {
  createStory,
  deleteStory,
  viewStory,
  getStoryFeed,
  createHighlight,
  deleteHighlight,
} from './stories.service';

const mockUser = (id: string) => ({
  id, username: `user_${id}`, displayName: `User ${id}`, avatarKey: null,
  phone: '+1555', phoneHash: 'h', bio: null, role: 'USER' as const,
  isPrivate: false, isVerified: false, isActive: true, followersCount: 0,
  followingCount: 0, postsCount: 0, lastSeenAt: null, deletedAt: null,
  createdAt: new Date(), updatedAt: new Date(),
});

const mockStory = (id: string, authorId: string, overrides = {}) => ({
  id, authorId, mediaKey: `stories/${authorId}/${id}.jpg`,
  mediaType: 'IMAGE' as const, audience: 'FOLLOWERS' as const, duration: 5,
  viewCount: 0, expiresAt: new Date(Date.now() + 86400000),
  deletedAt: null, createdAt: new Date(),
  author: mockUser(authorId), views: [],
  ...overrides,
});

describe('StoriesService', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('createStory', () => {
    it('creates a story and schedules expiry job', async () => {
      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(mockUser('u1'));
      vi.mocked(prisma.story.create).mockResolvedValueOnce(mockStory('s1', 'u1') as never);

      const result = await createStory('u1', {
        mediaKey: 'stories/u1/s1.jpg', mediaType: 'IMAGE',
        audience: 'FOLLOWERS', duration: 5,
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.id).toBe('s1');
    });

    it('returns error for non-existent user', async () => {
      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(null);
      const result = await createStory('ghost', { mediaKey: 'k', mediaType: 'IMAGE', audience: 'FOLLOWERS', duration: 5 });
      expect(result.ok).toBe(false);
    });
  });

  describe('deleteStory', () => {
    it('soft-deletes own story', async () => {
      vi.mocked(prisma.story.findFirst).mockResolvedValueOnce(mockStory('s1', 'u1') as never);
      vi.mocked(prisma.story.update).mockResolvedValueOnce({} as never);
      const result = await deleteStory('u1', 's1');
      expect(result.ok).toBe(true);
    });

    it('returns ForbiddenError when deleting another user story', async () => {
      vi.mocked(prisma.story.findFirst).mockResolvedValueOnce(mockStory('s1', 'u2') as never);
      const result = await deleteStory('u1', 's1');
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect((result.error as import('../../utils/errors').AppError).statusCode).toBe(403);
    });
  });

  describe('viewStory', () => {
    it('records a view and increments count', async () => {
      vi.mocked(prisma.story.findFirst).mockResolvedValueOnce(mockStory('s1', 'u2') as never);
      vi.mocked(prisma.storyView.findFirst).mockResolvedValueOnce(null);
      vi.mocked(prisma.$transaction).mockResolvedValueOnce([{}, {}] as never);

      const result = await viewStory('u1', 's1');
      expect(result.ok).toBe(true);
      expect(prisma.$transaction).toHaveBeenCalledOnce();
    });

    it('does not double-count the same viewer', async () => {
      vi.mocked(prisma.story.findFirst).mockResolvedValueOnce(mockStory('s1', 'u2') as never);
      vi.mocked(prisma.storyView.findFirst).mockResolvedValueOnce({ id: 'sv1' } as never);

      const result = await viewStory('u1', 's1');
      expect(result.ok).toBe(true);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('does not record author viewing their own story', async () => {
      vi.mocked(prisma.story.findFirst).mockResolvedValueOnce(mockStory('s1', 'u1') as never);
      const result = await viewStory('u1', 's1');
      expect(result.ok).toBe(true);
      expect(prisma.storyView.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('getStoryFeed', () => {
    it('returns stories grouped by author sorted by unviewed first', async () => {
      vi.mocked(prisma.follow.findMany).mockResolvedValueOnce([
        { followeeId: 'u2' } as never,
      ]);
      vi.mocked(prisma.story.findMany).mockResolvedValueOnce([
        { ...mockStory('s1', 'u2'), views: [] },
        { ...mockStory('s2', 'u1'), views: [{ viewerId: 'u1' }] },
      ] as never);

      const result = await getStoryFeed('u1');
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data).toHaveLength(2);
      // u2 has unviewed story — should be first
      expect(result.data[0]?.hasUnviewed).toBe(true);
    });
  });

  describe('createHighlight', () => {
    it('creates a highlight with valid stories', async () => {
      vi.mocked(prisma.story.findMany).mockResolvedValueOnce([
        { id: 's1' }, { id: 's2' },
      ] as never);
      vi.mocked(prisma.highlight.create).mockResolvedValueOnce({ id: 'h1' } as never);

      const result = await createHighlight('u1', {
        title: 'Summer', storyIds: ['s1', 's2'],
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.id).toBe('h1');
    });

    it('returns error when stories do not belong to user', async () => {
      vi.mocked(prisma.story.findMany).mockResolvedValueOnce([{ id: 's1' }] as never); // only 1 returned of 2 requested

      const result = await createHighlight('u1', {
        title: 'Test', storyIds: ['s1', 's-other'],
      });

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect((result.error as import('../../utils/errors').AppError).statusCode).toBe(422);
    });
  });

  describe('deleteHighlight', () => {
    it('deletes own highlight', async () => {
      vi.mocked(prisma.highlight.findFirst).mockResolvedValueOnce({ id: 'h1', authorId: 'u1', title: 'T', coverKey: null, createdAt: new Date(), updatedAt: new Date() } as never);
      vi.mocked(prisma.highlight.delete).mockResolvedValueOnce({} as never);

      const result = await deleteHighlight('u1', 'h1');
      expect(result.ok).toBe(true);
    });

    it('returns ForbiddenError for another user highlight', async () => {
      vi.mocked(prisma.highlight.findFirst).mockResolvedValueOnce({ id: 'h1', authorId: 'u2', title: 'T', coverKey: null, createdAt: new Date(), updatedAt: new Date() } as never);

      const result = await deleteHighlight('u1', 'h1');
      expect(result.ok).toBe(false);
    });
  });
});
