// backend/src/modules/auth/auth.test.ts
// Unit tests for auth service functions.
// Uses vitest mocks for Prisma, Redis, and Firebase.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { FastifyInstance } from 'fastify';

// ── Mock external dependencies ──────────────────────────────────────────────

vi.mock('../../config/database', () => ({
  prisma: {
    user: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    refreshToken: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    deviceToken: {
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock('../../config/redis', () => ({
  redis: {
    setex: vi.fn().mockResolvedValue('OK'),
    get: vi.fn().mockResolvedValue(null),
    del: vi.fn().mockResolvedValue(1),
    exists: vi.fn().mockResolvedValue(0),
    pipeline: vi.fn().mockReturnValue({
      del: vi.fn().mockReturnThis(),
      exec: vi.fn().mockResolvedValue([]),
    }),
  },
  RedisKeys: {
    refreshToken: (token: string) => `rt:${token}`,
    blacklistedToken: (jti: string) => `jti:${jti}`,
    userOnline: (id: string) => `presence:${id}`,
    userLastSeen: (id: string) => `lastseen:${id}`,
    userFeed: (id: string) => `feed:${id}`,
  },
}));

vi.mock('../../config/firebase', () => ({
  getFirebaseAuth: vi.fn().mockReturnValue({
    verifyIdToken: vi.fn(),
  }),
}));

vi.mock('../../utils/crypto', () => ({
  hashPhone: vi.fn().mockReturnValue('hashed_phone'),
  generateSecureToken: vi.fn().mockReturnValue('mock_secure_token_32chars_abcdefgh'),
}));

vi.mock('../../utils/mediaUrl', () => ({
  cdnUrlOrNull: vi.fn().mockReturnValue(null),
}));

// ── Import after mocks ──────────────────────────────────────────────────────

import { prisma } from '../../config/database';
import { redis } from '../../config/redis';
import { getFirebaseAuth } from '../../config/firebase';
import {
  verifyOtpAndIssueTokens,
  refreshAccessToken,
  logout,
  deleteAccount,
} from './auth.service';

// ── Test helpers ─────────────────────────────────────────────────────────────

const mockUser = {
  id: 'user-uuid-1',
  phone: '+15550001111',
  phoneHash: 'hashed_phone',
  username: 'alice_dev',
  displayName: 'Alice Dev',
  avatarKey: null,
  role: 'USER' as const,
  isActive: true,
  isPrivate: false,
  isVerified: false,
  deletedAt: null,
  followersCount: 0,
  followingCount: 0,
  postsCount: 0,
  lastSeenAt: null,
  bio: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const mockFastify = {
  jwt: {
    sign: vi.fn().mockReturnValue('mock.access.token'),
  },
} as unknown as FastifyInstance;

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('AuthService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('verifyOtpAndIssueTokens', () => {
    it('creates a new user and returns tokens on first login', async () => {
      // Arrange
      const firebaseAuth = getFirebaseAuth();
      vi.mocked(firebaseAuth.verifyIdToken).mockResolvedValueOnce({
        uid: 'firebase-uid-1',
        phone_number: '+15550001111',
      } as Parameters<typeof firebaseAuth.verifyIdToken>[0] extends string ? never : Awaited<ReturnType<typeof firebaseAuth.verifyIdToken>>);

      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(null); // user doesn't exist
      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(null); // username not taken
      vi.mocked(prisma.user.create).mockResolvedValueOnce({
        ...mockUser,
        username: 'user_50001111',
        displayName: 'user_50001111',
      });
      vi.mocked(prisma.refreshToken.create).mockResolvedValueOnce({
        id: 'rt-1',
        userId: mockUser.id,
        token: 'mock_secure_token_32chars_abcdefgh',
        expiresAt: new Date(),
        revokedAt: null,
        createdAt: new Date(),
      });

      // Act
      const result = await verifyOtpAndIssueTokens(mockFastify, 'firebase-id-token', '+15550001111');

      // Assert
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.isNewUser).toBe(true);
      expect(result.data.tokens.accessToken).toBe('mock.access.token');
      expect(result.data.tokens.refreshToken).toBe('mock_secure_token_32chars_abcdefgh');
      expect(prisma.user.create).toHaveBeenCalledOnce();
      expect(redis.setex).toHaveBeenCalledOnce();
    });

    it('returns existing user on subsequent logins', async () => {
      // Arrange
      const firebaseAuth = getFirebaseAuth();
      vi.mocked(firebaseAuth.verifyIdToken).mockResolvedValueOnce({
        uid: 'firebase-uid-1',
        phone_number: '+15550001111',
      } as Awaited<ReturnType<typeof firebaseAuth.verifyIdToken>>);

      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(mockUser);
      vi.mocked(prisma.refreshToken.create).mockResolvedValueOnce({
        id: 'rt-2',
        userId: mockUser.id,
        token: 'mock_secure_token_32chars_abcdefgh',
        expiresAt: new Date(),
        revokedAt: null,
        createdAt: new Date(),
      });

      // Act
      const result = await verifyOtpAndIssueTokens(mockFastify, 'firebase-id-token', '+15550001111');

      // Assert
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.isNewUser).toBe(false);
      expect(result.data.user.id).toBe(mockUser.id);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('returns error when Firebase token verification fails', async () => {
      // Arrange
      const firebaseAuth = getFirebaseAuth();
      vi.mocked(firebaseAuth.verifyIdToken).mockRejectedValueOnce(
        new Error('Firebase: ID token has expired'),
      );

      // Act
      const result = await verifyOtpAndIssueTokens(mockFastify, 'bad-token', '+15550001111');

      // Assert
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.statusCode).toBe(401);
    });

    it('returns error when phone number mismatches Firebase token', async () => {
      // Arrange
      const firebaseAuth = getFirebaseAuth();
      vi.mocked(firebaseAuth.verifyIdToken).mockResolvedValueOnce({
        uid: 'firebase-uid-1',
        phone_number: '+15550009999', // different from claimed
      } as Awaited<ReturnType<typeof firebaseAuth.verifyIdToken>>);

      // Act
      const result = await verifyOtpAndIssueTokens(mockFastify, 'firebase-id-token', '+15550001111');

      // Assert
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe('OTP_INVALID');
    });
  });

  describe('refreshAccessToken', () => {
    it('rotates refresh token and returns new pair', async () => {
      // Arrange
      vi.mocked(redis.get).mockResolvedValueOnce(mockUser.id);
      vi.mocked(prisma.refreshToken.findFirst).mockResolvedValueOnce({
        id: 'rt-1',
        userId: mockUser.id,
        token: 'old_refresh_token',
        expiresAt: new Date(Date.now() + 1000000),
        revokedAt: null,
        createdAt: new Date(),
        user: mockUser,
      } as Parameters<typeof prisma.refreshToken.findFirst>[0] extends undefined ? never : NonNullable<Awaited<ReturnType<typeof prisma.refreshToken.findFirst>>>);
      vi.mocked(prisma.refreshToken.update).mockResolvedValueOnce({} as never);
      vi.mocked(prisma.refreshToken.create).mockResolvedValueOnce({
        id: 'rt-2',
        userId: mockUser.id,
        token: 'new_refresh_token',
        expiresAt: new Date(),
        revokedAt: null,
        createdAt: new Date(),
      });

      // Act
      const result = await refreshAccessToken(mockFastify, 'old_refresh_token');

      // Assert
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.accessToken).toBe('mock.access.token');
      expect(prisma.refreshToken.update).toHaveBeenCalledWith({
        where: { id: 'rt-1' },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('returns error for expired or revoked refresh token', async () => {
      // Arrange
      vi.mocked(redis.get).mockResolvedValueOnce(null);
      vi.mocked(prisma.refreshToken.findFirst).mockResolvedValueOnce(null);

      // Act
      const result = await refreshAccessToken(mockFastify, 'invalid_token');

      // Assert
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe('TOKEN_INVALID');
    });
  });

  describe('logout', () => {
    it('revokes refresh token and blacklists access token JTI', async () => {
      // Arrange
      const jti = 'jwt-id-123';
      const exp = Math.floor(Date.now() / 1000) + 900; // 15 min from now
      vi.mocked(prisma.refreshToken.updateMany).mockResolvedValueOnce({ count: 1 });

      // Act
      const result = await logout(jti, exp, 'some_refresh_token');

      // Assert
      expect(result.ok).toBe(true);
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { token: 'some_refresh_token' },
        data: { revokedAt: expect.any(Date) },
      });
      expect(redis.del).toHaveBeenCalledWith(`rt:some_refresh_token`);
      expect(redis.setex).toHaveBeenCalledWith(`jti:${jti}`, expect.any(Number), '1');
    });
  });

  describe('deleteAccount', () => {
    it('soft-deletes user and anonymizes PII', async () => {
      // Arrange
      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(mockUser);
      const mockTx = {
        user: { update: vi.fn() },
        refreshToken: { updateMany: vi.fn() },
        deviceToken: { deleteMany: vi.fn() },
      };
      vi.mocked(prisma.$transaction).mockImplementationOnce(async (fn) => {
        // Call the transaction function with the mock tx
        await (fn as (tx: typeof mockTx) => Promise<void>)(mockTx);
      });

      // Act
      const result = await deleteAccount(mockUser.id);

      // Assert
      expect(result.ok).toBe(true);
    });

    it('returns NotFoundError for non-existent user', async () => {
      // Arrange
      vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(null);

      // Act
      const result = await deleteAccount('non-existent-id');

      // Assert
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.statusCode).toBe(404);
    });
  });
});
