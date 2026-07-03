// backend/src/modules/users/users.test.ts
// Unit tests for users service functions.

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock('../../config/database', () => ({
  prisma: {
    user: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
    follow: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      upsert: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
      update: vi.fn(),
    },
    block: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      upsert: vi.fn(),
      delete: vi.fn(),
    },
    closeFriend: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      upsert: vi.fn(),
      delete: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock('../../utils/mediaUrl', () => ({
  cdnUrlOrNull: vi.fn().mockReturnValue(null),
}));

// ── Import after mocks ──────────────────────────────────────────────────────

import { prisma } from '../../config/database';
import {
  getMyProfile,
  updateMyProfile,
  getUserById,
  followUser,
  unfollowUser,
  blockUser,
  addCloseFriend,
  suggestContacts,
} from './users.service';

// ── Mock data ─────────────────────────────────────────────────────────────────

const makeUser = (overrides: Partial<{
  id: string;
  username: string;
  isPrivate: boolean;
  deletedAt: null;
}> = {}) => ({
  id: 'user-1',
  phone: '+15550001111',
  phoneHash: 'hash1',
  username: 'alice',
  displayName: 'Alice',
  bio: null,
  avatarKey: null,
  role: 'USER' as const,
  isPrivate: false,
  isVerified: false,
  isActive: true,
  followersCount: 10,
  followingCount: 5,
  postsCount: 3,
  lastSeenAt: null,
  deletedAt: null,
  createdAt: new Date('2024-01-01'),
  updatedAt: new Date('2024-01-01'),
  ...overrides,
});

const alice = makeUser({ id: 'user-1', username: 'alice' });
const bob = makeUser({ id: 'user-2', username: 'bob' });

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('UsersService', () => {
  beforeEach(() => vi.clearAllMocks());

  // ── getMyProfile ─────────────────────────────────────────────────────────────

  describe('getMyProfile', () => {
    it('returns user profile when user exists', async () => {
      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(alice);

      const result = await getMyProfile(alice.id);

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.id).toBe(alice.id);
      expect(result.data.username).toBe('alice');
    });

    it('returns NotFoundError for missing user', async () => {
      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(null);

      const result = await getMyProfile('non-existent');

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.statusCode).toBe(404);
    });
  });

  // ── updateMyProfile ───────────────────────────────────────────────────────────

  describe('updateMyProfile', () => {
    it('updates username when not taken', async () => {
      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(null); // username not taken
      vi.mocked(prisma.user.update).mockResolvedValueOnce({
        ...alice,
        username: 'alice_new',
      });

      const result = await updateMyProfile(alice.id, { username: 'alice_new' });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.username).toBe('alice_new');
    });

    it('returns ConflictError when username is taken', async () => {
      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(bob); // username taken by bob

      const result = await updateMyProfile(alice.id, { username: 'bob' });

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.statusCode).toBe(409);
    });
  });

  // ── getUserById ───────────────────────────────────────────────────────────────

  describe('getUserById', () => {
    it('returns public profile with follow context', async () => {
      // All the parallel queries in getUserById
      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(bob);       // target user
      vi.mocked(prisma.follow.findFirst)
        .mockResolvedValueOnce({ id: 'f1', followerId: alice.id, followeeId: bob.id, status: 'ACCEPTED', createdAt: new Date(), updatedAt: new Date() }) // alice→bob follow
        .mockResolvedValueOnce(null)   // bob→alice follow
      vi.mocked(prisma.block.findFirst)
        .mockResolvedValueOnce(null)   // alice blocks bob?
        .mockResolvedValueOnce(null);  // bob blocks alice?

      const result = await getUserById(alice.id, bob.id);

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.isFollowing).toBe(true);
    });

    it('returns NotFoundError for deleted or non-existent user', async () => {
      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(null);
      vi.mocked(prisma.follow.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.block.findFirst).mockResolvedValue(null);

      const result = await getUserById(alice.id, 'ghost-id');

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.statusCode).toBe(404);
    });
  });

  // ── followUser ────────────────────────────────────────────────────────────────

  describe('followUser', () => {
    it('creates ACCEPTED follow for public account', async () => {
      vi.mocked(prisma.block.findFirst).mockResolvedValueOnce(null); // no block
      vi.mocked(prisma.follow.findFirst).mockResolvedValueOnce(null); // no existing follow
      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(bob);   // bob is public
      vi.mocked(prisma.$transaction).mockImplementationOnce(async (fn) => {
        const tx = {
          follow: { upsert: vi.fn() },
          user: { update: vi.fn() },
        };
        await (fn as (tx: typeof tx) => Promise<void>)(tx);
      });

      const result = await followUser(alice.id, bob.id);

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.status).toBe('ACCEPTED');
    });

    it('creates PENDING follow for private account', async () => {
      const privateUser = makeUser({ id: 'user-3', isPrivate: true });
      vi.mocked(prisma.block.findFirst).mockResolvedValueOnce(null);
      vi.mocked(prisma.follow.findFirst).mockResolvedValueOnce(null);
      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(privateUser);
      vi.mocked(prisma.$transaction).mockImplementationOnce(async (fn) => {
        const tx = {
          follow: { upsert: vi.fn() },
          user: { update: vi.fn() },
        };
        await (fn as (tx: typeof tx) => Promise<void>)(tx);
      });

      const result = await followUser(alice.id, privateUser.id);

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.status).toBe('PENDING');
    });

    it('returns error when following self', async () => {
      const result = await followUser(alice.id, alice.id);
      expect(result.ok).toBe(false);
    });

    it('returns AlreadyFollowingError for existing ACCEPTED follow', async () => {
      vi.mocked(prisma.block.findFirst).mockResolvedValueOnce(null);
      vi.mocked(prisma.follow.findFirst).mockResolvedValueOnce({
        id: 'f1',
        followerId: alice.id,
        followeeId: bob.id,
        status: 'ACCEPTED',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await followUser(alice.id, bob.id);

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.statusCode).toBe(409);
    });
  });

  // ── blockUser ─────────────────────────────────────────────────────────────────

  describe('blockUser', () => {
    it('blocks user and removes follow relationships', async () => {
      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(bob);
      vi.mocked(prisma.$transaction).mockImplementationOnce(async (fn) => {
        const tx = {
          block: { upsert: vi.fn() },
          follow: { deleteMany: vi.fn() },
        };
        await (fn as (tx: typeof tx) => Promise<void>)(tx);
      });

      const result = await blockUser(alice.id, bob.id);
      expect(result.ok).toBe(true);
    });

    it('returns error when blocking self', async () => {
      const result = await blockUser(alice.id, alice.id);
      expect(result.ok).toBe(false);
    });
  });

  // ── suggestContacts ───────────────────────────────────────────────────────────

  describe('suggestContacts', () => {
    it('returns matching users for provided phone hashes', async () => {
      vi.mocked(prisma.block.findMany).mockResolvedValueOnce([]);
      vi.mocked(prisma.user.findMany).mockResolvedValueOnce([bob]);

      const result = await suggestContacts(alice.id, ['hash_bob']);

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data).toHaveLength(1);
      expect(result.data[0].id).toBe(bob.id);
    });

    it('excludes blocked users from suggestions', async () => {
      vi.mocked(prisma.block.findMany).mockResolvedValueOnce([
        { blockerId: alice.id, blockedId: bob.id },
      ]);
      vi.mocked(prisma.user.findMany).mockResolvedValueOnce([]);

      const result = await suggestContacts(alice.id, ['hash_bob']);

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data).toHaveLength(0);
    });
  });

  // ── addCloseFriend ────────────────────────────────────────────────────────────

  describe('addCloseFriend', () => {
    it('adds close friend when follower relationship exists', async () => {
      vi.mocked(prisma.follow.findFirst).mockResolvedValueOnce({
        id: 'f1',
        followerId: alice.id,
        followeeId: bob.id,
        status: 'ACCEPTED',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      vi.mocked(prisma.closeFriend.upsert).mockResolvedValueOnce({} as never);

      const result = await addCloseFriend(alice.id, bob.id);
      expect(result.ok).toBe(true);
    });

    it('returns error when not following the user', async () => {
      vi.mocked(prisma.follow.findFirst).mockResolvedValueOnce(null);

      const result = await addCloseFriend(alice.id, bob.id);

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.statusCode).toBe(422);
    });
  });
});
