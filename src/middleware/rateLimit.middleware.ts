// backend/src/middleware/rateLimit.middleware.ts
// Per-route rate limiting helpers using @fastify/rate-limit (backed by Redis).
// Import and apply these configs to specific route groups.

import { env } from '../config/env';

// Rate limit configurations for different route types
export const rateLimitConfigs = {
  // Auth endpoints: very tight limit to prevent OTP abuse
  auth: {
    max: 10,
    timeWindow: 60 * 1000, // 1 minute
    keyGenerator: (request: { ip: string }) => `rl_auth:${request.ip}`,
    errorResponseBuilder: () => ({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many authentication attempts. Please wait 1 minute.',
      },
    }),
  },

  // Upload endpoints: moderate limit
  upload: {
    max: 20,
    timeWindow: 60 * 1000,
    keyGenerator: (request: { ip: string }) => `rl_upload:${request.ip}`,
    errorResponseBuilder: () => ({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Upload limit reached. Please wait before uploading again.',
      },
    }),
  },

  // General API endpoints
  general: {
    max: env.RATE_LIMIT_MAX,
    timeWindow: env.RATE_LIMIT_WINDOW_MS,
    keyGenerator: (request: { ip: string }) => `rl_api:${request.ip}`,
    errorResponseBuilder: () => ({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please slow down.',
      },
    }),
  },

  // Messaging — higher limit since users send many messages
  messaging: {
    max: 300,
    timeWindow: 60 * 1000,
    keyGenerator: (request: { ip: string; user?: { id: string } }) =>
      `rl_msg:${request.user?.id ?? request.ip}`,
    errorResponseBuilder: () => ({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Message rate limit reached.',
      },
    }),
  },
} as const;
