// backend/src/modules/auth/auth.routes.ts
// Auth route registration with rate limiting.

import type { FastifyInstance } from 'fastify';
import fastifyRateLimit from '@fastify/rate-limit';
import { sendOtp, verifyOtp, refreshToken, logout, deleteAccount } from './auth.controller';
import { authenticate } from '../../middleware/auth.middleware';
import {
  sendOtpJsonSchema,
  verifyOtpJsonSchema,
  refreshTokenJsonSchema,
  logoutJsonSchema,
  deleteAccountJsonSchema,
} from './auth.schema';

export default async function authRoutes(fastify: FastifyInstance): Promise<void> {
  // Apply tight rate limiting to all auth routes
  await fastify.register(fastifyRateLimit, {
    max: 10,
    timeWindow: '1 minute',
    keyGenerator: (request) => `rl_auth:${request.ip}`,
    errorResponseBuilder: () => ({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many authentication attempts. Please wait 1 minute.',
      },
    }),
  });

  // POST /v1/auth/send-otp
  fastify.post('/send-otp', { schema: sendOtpJsonSchema }, sendOtp);

  // POST /v1/auth/verify-otp
  fastify.post('/verify-otp', { schema: verifyOtpJsonSchema }, verifyOtp(fastify));

  // POST /v1/auth/refresh
  fastify.post('/refresh', { schema: refreshTokenJsonSchema }, refreshToken(fastify));

  // POST /v1/auth/logout  (requires auth)
  fastify.post(
    '/logout',
    {
      schema: logoutJsonSchema,
      preHandler: [authenticate],
    },
    logout,
  );

  // DELETE /v1/auth/account  (requires auth)
  fastify.delete(
    '/account',
    {
      schema: deleteAccountJsonSchema,
      preHandler: [authenticate],
    },
    deleteAccount,
  );
}
