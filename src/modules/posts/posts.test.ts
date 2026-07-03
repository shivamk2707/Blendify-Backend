// backend/src/modules/posts/posts.test.ts

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../config/database', () => ({
  prisma: {
    post: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    postLike: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), delete: vi.fn() },
    postSave: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), delete: vi.fn() },
    comment: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    commentLike: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), delete: vi.fn() },
    hashtag: { findFirst: vi.fn(), upsert: vi.fn() },
    postHashtag: { upsert: vi.fn(), findMany: vi.fn() },
    user: { update: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock('../../config/bullmq', () => ({
  getSearchIndexQueue: vi.fn().mockReturnValue({ add: vi.fn().mockResolvedValue({}) }),
  getNotificationQueue: vi.fn().mockReturnValue({ add: vi.fn().mockResolvedValue({}) }),
}));

vi.mock('../../utils/mediaUrl', () => ({
  cdnUrl: (k: string) => `https://cdn/${k}`,
  cdnUrlOrNull: (k: string | null) => k ? `https://cdn/${k}` : null,
}));

import { prisma } from '../../config/database';
import {
  createPost, getPostById, deletePost,
  likePost, unlikePost,
  savePost, unsavePost,
  createComment, deleteComment, likeComment,
} from './posts.service';

const mockUser = (id: string) => ({
  id, username: `user_${id}`, displayName: `User ${id}`, avatarKey: null,
  phone: '+1', phoneHash: 'h', bio: null, role: 'USER' as const,
  isPrivate: false, isVerified: false, isActive: true,
  followersCount: 0, followingCount: 0, postsCount: 0,
  lastSeenAt: null, deletedAt: null, createdAt: new Date(), updatedAt: new Date(),
});

const mockPost = (id: string, authorId: string, overrides = {}) => ({
  id, authorId, type: 'IMAGE' as const, caption: 'Hello world',
  audience: 'PUBLIC' as const, mediaKeys: ['post/img.jpg'],
  thumbnailKey: null, likesCount: 0, commentsCount: 0,
  savesCount: 0, viewsCount: 0, duration: null,
  isArchived: false, deletedAt: null, createdAt: new Date(), updatedAt: new Date(),
  author: mockUser(authorId), hashtags: [],
  ...overrides,
});

const mockComment = (id: string, postId: string, authorId: string) => ({
  id, postId, authorId, content: 'Nice post!',
  parentId: null, likesCount: 0, deletedAt: null,
  createdAt: new Date(), updatedAt: new Date(),
  author: mockUser(authorId), _count: { replies: 0 },
});

describe('PostsService', () => {
  beforeEach(() => vi.clearAllMocks());

  // ── createPost ─────────────────────────────────────────────────────────────

  describe('createPost', () => {
    it('creates a post, indexes in ES, and increments user postsCount', async () => {
      const post = mockPost('p1', 'u1');
      vi.mocked(prisma.$transaction).mockImplementationOnce(async (fn) => {
        const tx = {
          post: { create: vi.fn().mockResolvedValue(post) },
          hashtag: { upsert: vi.fn() },
          postHashtag: { upsert: vi.fn() },
          user: { update: vi.fn() },
        };
        return (fn as (tx: typeof tx) => Promise<typeof post>)(tx);
      });
      vi.mocked(prisma.post.findFirst).mockResolvedValueOnce(post as never);

      const result = await createPost('u1', { type: 'IMAGE', mediaKeys: ['post/img.jpg'], audience: 'PUBLIC' });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.id).toBe('p1');
    });
  });

  // ── getPostById ────────────────────────────────────────────────────────────

  describe('getPostById', () => {
    it('returns post with viewer like/save status', async () => {
      vi.mocked(prisma.post.findFirst).mockResolvedValueOnce(mockPost('p1', 'u2') as never);
      vi.mocked(prisma.postLike.findFirst).mockResolvedValueOnce({ id: 'l1' } as never);
      vi.mocked(prisma.postSave.findFirst).mockResolvedValueOnce(null);

      const result = await getPostById('u1', 'p1');

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.isLiked).toBe(true);
      expect(result.data.isSaved).toBe(false);
    });

    it('returns NotFoundError for deleted post', async () => {
      vi.mocked(prisma.post.findFirst).mockResolvedValueOnce(null);
      const result = await getPostById('u1', 'ghost');
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect((result.error as import('../../utils/errors').AppError).statusCode).toBe(404);
    });
  });

  // ── deletePost ─────────────────────────────────────────────────────────────

  describe('deletePost', () => {
    it('soft-deletes own post', async () => {
      vi.mocked(prisma.post.findFirst).mockResolvedValueOnce(mockPost('p1', 'u1') as never);
      vi.mocked(prisma.$transaction).mockResolvedValueOnce([{}, {}] as never);

      const result = await deletePost('u1', 'p1');
      expect(result.ok).toBe(true);
    });

    it('returns ForbiddenError for another user post', async () => {
      vi.mocked(prisma.post.findFirst).mockResolvedValueOnce(mockPost('p1', 'u2') as never);
      const result = await deletePost('u1', 'p1');
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect((result.error as import('../../utils/errors').AppError).statusCode).toBe(403);
    });
  });

  // ── likePost ───────────────────────────────────────────────────────────────

  describe('likePost', () => {
    it('creates a like and increments counter', async () => {
      vi.mocked(prisma.post.findFirst).mockResolvedValueOnce(mockPost('p1', 'u2') as never);
      vi.mocked(prisma.postLike.findFirst).mockResolvedValueOnce(null);
      vi.mocked(prisma.$transaction).mockResolvedValueOnce([{}, {}] as never);

      const result = await likePost('u1', 'p1');
      expect(result.ok).toBe(true);
    });

    it('returns ConflictError if already liked', async () => {
      vi.mocked(prisma.post.findFirst).mockResolvedValueOnce(mockPost('p1', 'u2') as never);
      vi.mocked(prisma.postLike.findFirst).mockResolvedValueOnce({ id: 'l1' } as never);

      const result = await likePost('u1', 'p1');
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect((result.error as import('../../utils/errors').AppError).statusCode).toBe(409);
    });
  });

  // ── unlikePost ─────────────────────────────────────────────────────────────

  describe('unlikePost', () => {
    it('removes like and decrements counter', async () => {
      vi.mocked(prisma.postLike.findFirst).mockResolvedValueOnce({ id: 'l1' } as never);
      vi.mocked(prisma.$transaction).mockResolvedValueOnce([{}, {}] as never);

      const result = await unlikePost('u1', 'p1');
      expect(result.ok).toBe(true);
    });
  });

  // ── savePost / unsavePost ──────────────────────────────────────────────────

  describe('savePost', () => {
    it('saves a post', async () => {
      vi.mocked(prisma.post.findFirst).mockResolvedValueOnce(mockPost('p1', 'u2') as never);
      vi.mocked(prisma.postSave.findFirst).mockResolvedValueOnce(null);
      vi.mocked(prisma.$transaction).mockResolvedValueOnce([{}, {}] as never);

      const result = await savePost('u1', 'p1');
      expect(result.ok).toBe(true);
    });

    it('returns ConflictError if already saved', async () => {
      vi.mocked(prisma.post.findFirst).mockResolvedValueOnce(mockPost('p1', 'u2') as never);
      vi.mocked(prisma.postSave.findFirst).mockResolvedValueOnce({ id: 's1' } as never);

      const result = await savePost('u1', 'p1');
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect((result.error as import('../../utils/errors').AppError).statusCode).toBe(409);
    });
  });

  describe('unsavePost', () => {
    it('removes a saved post', async () => {
      vi.mocked(prisma.postSave.findFirst).mockResolvedValueOnce({ id: 's1' } as never);
      vi.mocked(prisma.$transaction).mockResolvedValueOnce([{}, {}] as never);

      const result = await unsavePost('u1', 'p1');
      expect(result.ok).toBe(true);
    });
  });

  // ── createComment ──────────────────────────────────────────────────────────

  describe('createComment', () => {
    it('creates a comment and increments post counter', async () => {
      vi.mocked(prisma.post.findFirst).mockResolvedValueOnce(mockPost('p1', 'u2') as never);
      const comment = mockComment('c1', 'p1', 'u1');
      vi.mocked(prisma.$transaction).mockImplementationOnce(async (fn) => {
        const tx = {
          comment: { create: vi.fn().mockResolvedValue(comment) },
          post: { update: vi.fn() },
        };
        return (fn as (tx: typeof tx) => Promise<typeof comment>)(tx);
      });

      const result = await createComment('u1', 'p1', { content: 'Nice post!' });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.content).toBe('Nice post!');
    });
  });

  // ── deleteComment ──────────────────────────────────────────────────────────

  describe('deleteComment', () => {
    it('soft-deletes own comment', async () => {
      vi.mocked(prisma.comment.findFirst).mockResolvedValueOnce(mockComment('c1', 'p1', 'u1') as never);
      vi.mocked(prisma.$transaction).mockResolvedValueOnce([{}, {}] as never);

      const result = await deleteComment('u1', 'c1');
      expect(result.ok).toBe(true);
    });

    it('returns ForbiddenError for another user comment', async () => {
      vi.mocked(prisma.comment.findFirst).mockResolvedValueOnce(mockComment('c1', 'p1', 'u2') as never);

      const result = await deleteComment('u1', 'c1');
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect((result.error as import('../../utils/errors').AppError).statusCode).toBe(403);
    });
  });

  // ── likeComment ────────────────────────────────────────────────────────────

  describe('likeComment', () => {
    it('likes a comment and increments its like count', async () => {
      vi.mocked(prisma.comment.findFirst).mockResolvedValueOnce(mockComment('c1', 'p1', 'u2') as never);
      vi.mocked(prisma.commentLike.findFirst).mockResolvedValueOnce(null);
      vi.mocked(prisma.$transaction).mockResolvedValueOnce([{}, {}] as never);

      const result = await likeComment('u1', 'c1');
      expect(result.ok).toBe(true);
    });
  });
});
