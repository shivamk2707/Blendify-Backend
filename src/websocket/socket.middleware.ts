// backend/src/websocket/socket.middleware.ts
// JWT authentication middleware for Socket.io connections.
// Runs on every new socket connection before any event handlers.

import type { Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/database';
import { redis, RedisKeys } from '../config/redis';
import { env } from '../config/env';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
} from '../types/socket.d';

type AppSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

interface JwtPayload {
  sub: string;
  jti: string;
  iat: number;
  exp: number;
}

export const socketAuthMiddleware = async (
  socket: AppSocket,
  next: (err?: Error) => void,
): Promise<void> => {
  try {
    // Token passed via handshake.auth.token from Flutter client
    const token = socket.handshake.auth?.token as string | undefined;

    if (!token) {
      next(new Error('Authentication token is required'));
      return;
    }

    // Verify JWT signature
    let payload: JwtPayload;
    try {
      const publicKey = env.JWT_ACCESS_PUBLIC_KEY.replace(/\\n/g, '\n');
      payload = jwt.verify(token, publicKey, { algorithms: ['RS256'] }) as JwtPayload;
    } catch (jwtErr) {
      const msg = jwtErr instanceof Error && jwtErr.name === 'TokenExpiredError'
        ? 'Token has expired'
        : 'Token is invalid';
      next(new Error(msg));
      return;
    }

    // Check JTI blacklist (logout)
    const isBlacklisted = await redis.exists(RedisKeys.blacklistedToken(payload.jti));
    if (isBlacklisted) {
      next(new Error('Token has been revoked'));
      return;
    }

    // Load user
    const user = await prisma.user.findFirst({
      where: { id: payload.sub, deletedAt: null, isActive: true },
      select: { id: true, username: true, displayName: true, role: true, isActive: true, avatarKey: true },
    });

    if (!user) {
      next(new Error('User not found'));
      return;
    }

    // Attach user to socket data — available in all handlers
    socket.data.user = user;

    next();
  } catch (_err) {
    next(new Error('Authentication failed'));
  }
};
