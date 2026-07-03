// backend/src/middleware/auth.middleware.ts
// JWT verification preHandler.
// Attaches the full user object to req.user after verifying the access token.

import type { FastifyRequest, FastifyReply } from 'fastify';
import { prisma } from '../config/database';
import { redis, RedisKeys } from '../config/redis';
import { UnauthorizedError, TokenExpiredError, TokenInvalidError, NotFoundError } from '../utils/errors';

interface JwtPayload {
  sub: string;
  jti: string;
  iat: number;
  exp: number;
}

/**
 * preHandler hook — verifies the Bearer JWT, checks the token is not blacklisted,
 * loads the user from DB, and attaches it to req.user.
 *
 * Usage: { preHandler: [fastify.authenticate] }
 */
export const authenticate = async (
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> => {
  try {
    // Verify the JWT signature and expiry using @fastify/jwt
    await request.jwtVerify();
  } catch (err) {
    const error = err as Error;
    if (error.message.toLowerCase().includes('expired')) {
      throw new TokenExpiredError();
    }
    throw new TokenInvalidError();
  }

  const payload = request.user as unknown as JwtPayload;

  if (!payload?.sub || !payload?.jti) {
    throw new TokenInvalidError();
  }

  // Check if this token JTI has been blacklisted (logout)
  const isBlacklisted = await redis.exists(RedisKeys.blacklistedToken(payload.jti));
  if (isBlacklisted) {
    throw new TokenInvalidError();
  }

  // Load user from DB to get current role, active status, etc.
  // We use findFirst with soft-delete middleware active.
  const user = await prisma.user.findFirst({
    where: { id: payload.sub },
    select: {
      id: true,
      username: true,
      displayName: true,
      role: true,
      isActive: true,
      avatarKey: true,
      deletedAt: true,
    },
  });

  if (!user || user.deletedAt !== null) {
    throw new NotFoundError('User account');
  }

  if (!user.isActive) {
    throw new UnauthorizedError('Your account has been suspended', 'ACCOUNT_SUSPENDED');
  }

  // Attach to request — controllers can access req.user freely
  request.user = {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    isActive: user.isActive,
    avatarKey: user.avatarKey,
  };

  // Store JWT payload for downstream use (e.g., logout needs jti)
  request.jwtPayload = {
    sub: payload.sub,
    jti: payload.jti,
    iat: payload.iat,
    exp: payload.exp,
  };
};
