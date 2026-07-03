// backend/src/config/redis.ts
// ioredis client singleton. Two clients are exported:
//   - redis:    general-purpose (cache, sessions, rate limiting)
//   - redisPub: publisher for Socket.io Redis adapter
//   - redisSub: subscriber for Socket.io Redis adapter
// Socket.io adapter requires separate pub/sub connections.

import Redis from 'ioredis';
import { env } from './env';

const redisOptions = {
  maxRetriesPerRequest: null, // required by BullMQ
  enableReadyCheck: true,
  retryStrategy: (times: number): number | null => {
    if (times > 10) {
      console.error('Redis: max retries reached, giving up');
      return null;
    }
    // Exponential backoff: 100ms, 200ms, 400ms... max 3s
    return Math.min(times * 100, 3000);
  },
  reconnectOnError: (err: Error): boolean => {
    const targetErrors = ['READONLY', 'ECONNRESET', 'ETIMEDOUT'];
    return targetErrors.some((e) => err.message.includes(e));
  },
};

// General-purpose Redis client
export const redis = new Redis(env.REDIS_URL, {
  ...redisOptions,
  lazyConnect: false,
});

// Publisher client (Socket.io adapter)
export const redisPub = new Redis(env.REDIS_URL, {
  ...redisOptions,
  lazyConnect: false,
});

// Subscriber client (Socket.io adapter)
export const redisSub = new Redis(env.REDIS_URL, {
  ...redisOptions,
  lazyConnect: false,
});

redis.on('connect', () => {
  // Intentionally using console for infrastructure-level logs
  // that need to appear before the Pino logger is initialized
  process.stdout.write('Redis: connected\n');
});

redis.on('error', (err: Error) => {
  process.stderr.write(`Redis: error — ${err.message}\n`);
});

// Key namespace helpers to avoid collisions
export const RedisKeys = {
  // Auth
  refreshToken: (tokenId: string) => `rt:${tokenId}`,
  blacklistedToken: (jti: string) => `jti:${jti}`,

  // User presence
  userOnline: (userId: string) => `presence:${userId}`,
  userLastSeen: (userId: string) => `lastseen:${userId}`,

  // Rate limiting
  rateLimit: (ip: string, route: string) => `rl:${ip}:${route}`,

  // Feed cache
  userFeed: (userId: string) => `feed:${userId}`,
  userFeedCursor: (userId: string) => `feed_cursor:${userId}`,

  // Snap streaks
  snapStreak: (user1: string, user2: string) => {
    const sorted = [user1, user2].sort();
    return `streak:${sorted[0]}:${sorted[1]}`;
  },

  // OTP (for Twilio fallback, not Firebase — stored briefly for verification)
  otpAttempts: (phone: string) => `otp_attempts:${phone}`,

  // Typing indicators
  typing: (chatId: string, userId: string) => `typing:${chatId}:${userId}`,
} as const;

export default redis;
