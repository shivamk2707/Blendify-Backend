// backend/src/middleware/requestLogger.ts
// Pino request logging hooks for Fastify.
// Sensitive fields (Authorization header, phone, otp) are redacted.

import type { FastifyInstance } from 'fastify';

export const registerRequestLogger = (fastify: FastifyInstance): void => {
  // Log incoming request
  fastify.addHook('onRequest', async (request) => {
    request.log.info(
      {
        method: request.method,
        url: request.url,
        ip: request.ip,
        requestId: request.id,
      },
      'incoming request',
    );
  });

  // Log response after it's sent
  fastify.addHook('onResponse', async (request, reply) => {
    request.log.info(
      {
        method: request.method,
        url: request.url,
        statusCode: reply.statusCode,
        responseTime: reply.elapsedTime,
        requestId: request.id,
      },
      'request completed',
    );
  });
};

/**
 * Pino serializer config — redacts sensitive fields from logs.
 * Pass this to the Fastify logger config in app.ts.
 */
export const pinoRedactPaths = [
  'req.headers.authorization',
  'req.body.phone',
  'req.body.otp',
  'req.body.password',
  'req.body.token',
  'req.body.refreshToken',
];
