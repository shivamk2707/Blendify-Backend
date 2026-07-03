// backend/src/middleware/errorHandler.ts
// Global Fastify error handler.
// Catches all errors (AppError subclasses, Zod validation errors, JWT errors, unknown)
// and formats them into the standard API error envelope.

import type { FastifyInstance, FastifyError, FastifyRequest, FastifyReply } from 'fastify';
import { ZodError } from 'zod';
import { AppError, isAppError } from '../utils/errors';
import { errorResponse } from '../utils/response';

export const registerErrorHandler = (fastify: FastifyInstance): void => {
  fastify.setErrorHandler(
    (error: FastifyError | Error | AppError | ZodError, request: FastifyRequest, reply: FastifyReply) => {
      const log = request.log;

      // 1. Handle our typed AppError
      if (isAppError(error)) {
        if (error.isOperational) {
          log.warn({ err: error, code: error.code }, error.message);
        } else {
          log.error({ err: error, code: error.code }, 'Non-operational AppError');
        }
        return reply.status(error.statusCode).send(
          errorResponse(error.code, error.message, error.details),
        );
      }

      // 2. Handle Zod validation errors (shouldn't normally reach here since
      //    Fastify validates schemas before reaching handlers, but just in case)
      if (error instanceof ZodError) {
        const details: Record<string, unknown> = {};
        error.errors.forEach((e) => {
          const path = e.path.join('.');
          details[path] = e.message;
        });
        log.warn({ err: error }, 'Zod validation error');
        return reply.status(400).send(
          errorResponse('VALIDATION_ERROR', 'Request validation failed', details),
        );
      }

      // 3. Handle Fastify built-in errors (schema validation, route not found, etc.)
      const fastifyError = error as FastifyError;
      if (fastifyError.statusCode) {
        const statusCode = fastifyError.statusCode;

        // Fastify schema validation error
        if (statusCode === 400 && fastifyError.validation) {
          const details: Record<string, unknown> = {};
          fastifyError.validation.forEach((v) => {
            const key = v.instancePath.replace('/', '') || v.params?.missingProperty as string || 'unknown';
            details[key] = v.message ?? 'Invalid value';
          });
          log.warn({ err: error }, 'Schema validation error');
          return reply.status(400).send(
            errorResponse('VALIDATION_ERROR', 'Request validation failed', details),
          );
        }

        // JWT errors
        if (statusCode === 401) {
          const code = error.message.includes('expired') ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID';
          return reply.status(401).send(errorResponse(code, error.message));
        }

        // 404 (route not found)
        if (statusCode === 404) {
          return reply.status(404).send(
            errorResponse('NOT_FOUND', 'The requested endpoint does not exist'),
          );
        }

        // 429 (rate limit from @fastify/rate-limit)
        if (statusCode === 429) {
          return reply.status(429).send(
            errorResponse('RATE_LIMITED', 'Too many requests, please slow down'),
          );
        }

        log.error({ err: error }, `Fastify error ${statusCode}`);
        return reply.status(statusCode).send(
          errorResponse('INTERNAL_SERVER_ERROR', error.message),
        );
      }

      // 4. Unhandled / unexpected errors — return 500 and log fully
      log.error({ err: error }, 'Unhandled server error');
      return reply.status(500).send(
        errorResponse(
          'INTERNAL_SERVER_ERROR',
          'An unexpected error occurred. Please try again later.',
        ),
      );
    },
  );

  // Handle 404 for unregistered routes
  fastify.setNotFoundHandler((_request: FastifyRequest, reply: FastifyReply) => {
    return reply.status(404).send(
      errorResponse('NOT_FOUND', 'The requested endpoint does not exist'),
    );
  });
};
