// backend/src/modules/auth/auth.service.ts
// All auth business logic — Firebase token verification, JWT issuance,
// user creation, refresh token rotation, logout, account deletion.

import type { FastifyInstance } from 'fastify';
import { prisma } from '../../config/database';
import { redis, RedisKeys } from '../../config/redis';
import { getFirebaseAuth } from '../../config/firebase';
import { env } from '../../config/env';
import { hashPhone, generateSecureToken } from '../../utils/crypto';
import { cdnUrlOrNull } from '../../utils/mediaUrl';
import {
  UnauthorizedError,
  NotFoundError,
  InternalError,
  TokenInvalidError,
} from '../../utils/errors';
import { ok, err, type Result } from '../../utils/response';
import type {
  TokenPair,
  AuthUserOutput,
  VerifyOtpResponse,
} from './auth.schema';

// ── Constants ────────────────────────────────────────────────────────────────

const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const ACCESS_TOKEN_EXPIRES_SECONDS = 15 * 60;          // 15 minutes

// Username generation: used for new users who haven't set one yet
const generateUsername = (phone: string): string => {
  const digits = phone.replace(/\D/g, '').slice(-8);
  return `user_${digits}`;
};

// ── Service functions ─────────────────────────────────────────────────────────

/**
 * Verify a Firebase ID token issued after successful phone OTP on the client.
 * If the user doesn't exist, create a new account.
 * Returns a JWT access/refresh token pair + the user profile.
 */
export const verifyOtpAndIssueTokens = async (
  fastify: FastifyInstance,
  idToken: string,
  phone: string,
): Promise<Result<VerifyOtpResponse>> => {
  // 1. Verify Firebase ID token
  let firebaseUid: string;
  let firebasePhone: string | undefined;

  try {
    const decoded = await getFirebaseAuth().verifyIdToken(idToken, true);
    firebaseUid = decoded.uid;
    firebasePhone = decoded.phone_number;
  } catch (firebaseErr) {
    const message = firebaseErr instanceof Error ? firebaseErr.message : 'Firebase verification failed';
    return err(new UnauthorizedError(`OTP verification failed: ${message}`, 'FIREBASE_ERROR'));
  }

  // 2. Ensure the phone number matches what the client claims
  if (firebasePhone && firebasePhone !== phone) {
    return err(new UnauthorizedError('Phone number mismatch', 'OTP_INVALID'));
  }

  // 3. Upsert user — create if first login, load if returning
  let isNewUser = false;
  const phoneHash = hashPhone(phone);

  let user = await prisma.user.findFirst({ where: { phone } });

  if (!user) {
    isNewUser = true;
    const tentativeUsername = generateUsername(phone);
    // Ensure username uniqueness — append random suffix if taken
    const existingWithUsername = await prisma.user.findFirst({
      where: { username: tentativeUsername },
    });
    const finalUsername = existingWithUsername
      ? `${tentativeUsername}_${Math.floor(Math.random() * 10000)}`
      : tentativeUsername;

    user = await prisma.user.create({
      data: {
        phone,
        phoneHash,
        username: finalUsername,
        displayName: finalUsername, // temporary, user sets this in profile setup
      },
    });
  }

  // 4. Issue JWT access token
  const jti = generateSecureToken(16); // unique JWT ID for blacklisting on logout
  const accessToken = fastify.jwt.sign(
    { sub: user.id, jti },
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN },
  );

  // 5. Issue opaque refresh token, store in Postgres + Redis
  const rawRefreshToken = generateSecureToken();
  const refreshExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      token: rawRefreshToken,
      expiresAt: refreshExpiresAt,
    },
  });

  // Also cache in Redis for O(1) lookup on refresh
  await redis.setex(
    RedisKeys.refreshToken(rawRefreshToken),
    REFRESH_TOKEN_TTL_SECONDS,
    user.id,
  );

  // 6. Determine if profile is complete (username is not auto-generated format)
  const isProfileComplete =
    !user.username.startsWith('user_') || user.displayName !== user.username;

  return ok({
    tokens: {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresIn: ACCESS_TOKEN_EXPIRES_SECONDS,
    },
    user: {
      id: user.id,
      phone: user.phone,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: cdnUrlOrNull(user.avatarKey),
      isProfileComplete,
      role: user.role,
    },
    isNewUser,
  });
};

/**
 * Rotate the refresh token.
 * Validates the existing token, revokes it, and issues a new pair.
 * This implements refresh token rotation for security.
 */
export const refreshAccessToken = async (
  fastify: FastifyInstance,
  refreshToken: string,
): Promise<Result<TokenPair>> => {
  // 1. Look up token in Redis (fast path)
  const cachedUserId = await redis.get(RedisKeys.refreshToken(refreshToken));

  if (!cachedUserId) {
    // Fallback: check DB (Redis may have evicted it)
    const dbToken = await prisma.refreshToken.findFirst({
      where: {
        token: refreshToken,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (!dbToken) {
      return err(new TokenInvalidError());
    }
  }

  // 2. Load full token record from DB to get userId
  const tokenRecord = await prisma.refreshToken.findFirst({
    where: {
      token: refreshToken,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    include: { user: true },
  });

  if (!tokenRecord) {
    return err(new TokenInvalidError());
  }

  const user = tokenRecord.user;

  if (!user.isActive || user.deletedAt !== null) {
    return err(new UnauthorizedError('Account is not active', 'ACCOUNT_SUSPENDED'));
  }

  // 3. Revoke old token (rotation — old token is now invalid)
  await prisma.refreshToken.update({
    where: { id: tokenRecord.id },
    data: { revokedAt: new Date() },
  });
  await redis.del(RedisKeys.refreshToken(refreshToken));

  // 4. Issue new token pair
  const jti = generateSecureToken(16);
  const accessToken = fastify.jwt.sign(
    { sub: user.id, jti },
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN },
  );

  const newRawRefreshToken = generateSecureToken();
  const refreshExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      token: newRawRefreshToken,
      expiresAt: refreshExpiresAt,
    },
  });

  await redis.setex(
    RedisKeys.refreshToken(newRawRefreshToken),
    REFRESH_TOKEN_TTL_SECONDS,
    user.id,
  );

  return ok({
    accessToken,
    refreshToken: newRawRefreshToken,
    expiresIn: ACCESS_TOKEN_EXPIRES_SECONDS,
  });
};

/**
 * Logout — revokes refresh token and blacklists the access token JTI.
 */
export const logout = async (
  jti: string,
  accessTokenExp: number,
  refreshToken: string,
): Promise<Result<void>> => {
  // Revoke refresh token in DB
  await prisma.refreshToken.updateMany({
    where: { token: refreshToken },
    data: { revokedAt: new Date() },
  });

  // Remove from Redis cache
  await redis.del(RedisKeys.refreshToken(refreshToken));

  // Blacklist the access token JTI until it expires naturally
  const ttlSeconds = Math.max(0, accessTokenExp - Math.floor(Date.now() / 1000));
  if (ttlSeconds > 0) {
    await redis.setex(RedisKeys.blacklistedToken(jti), ttlSeconds, '1');
  }

  return ok(undefined);
};

/**
 * Soft-delete the user account (GDPR right to erasure).
 * Sets deletedAt, anonymizes PII, revokes all tokens.
 */
export const deleteAccount = async (userId: string): Promise<Result<void>> => {
  const user = await prisma.user.findFirst({ where: { id: userId } });
  if (!user) {
    return err(new NotFoundError('User'));
  }

  try {
    await prisma.$transaction(async (tx) => {
      // Anonymize PII
      await tx.user.update({
        where: { id: userId },
        data: {
          deletedAt: new Date(),
          phone: `deleted_${userId}`,
          phoneHash: `deleted_${userId}`,
          displayName: 'Deleted User',
          bio: null,
          avatarKey: null,
          isActive: false,
        },
      });

      // Revoke all refresh tokens
      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      // Remove device tokens (no more push notifications)
      await tx.deviceToken.deleteMany({ where: { userId } });
    });

    // Clear any Redis keys for this user
    const pipeline = redis.pipeline();
    pipeline.del(RedisKeys.userOnline(userId));
    pipeline.del(RedisKeys.userLastSeen(userId));
    pipeline.del(RedisKeys.userFeed(userId));
    await pipeline.exec();

    return ok(undefined);
  } catch (_txErr) {
    return err(new InternalError('Failed to delete account'));
  }
};

/**
 * Register or update a device FCM token for push notifications.
 */
export const registerDeviceToken = async (
  userId: string,
  token: string,
  platform: 'IOS' | 'ANDROID' | 'WEB',
): Promise<Result<void>> => {
  try {
    await prisma.deviceToken.upsert({
      where: { token },
      create: { userId, token, platform },
      update: { userId, updatedAt: new Date() },
    });
    return ok(undefined);
  } catch (_dbErr) {
    return err(new InternalError('Failed to register device token'));
  }
};
