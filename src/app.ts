// backend/src/app.ts
// Fastify application factory — registers all plugins, middleware, and routes.

import Fastify, { type FastifyInstance } from 'fastify';
import { env } from './config/env';
import { registerErrorHandler } from './middleware/errorHandler';
import { registerRequestLogger, pinoRedactPaths } from './middleware/requestLogger';

// Plugins
import jwtPlugin from './plugins/jwt.plugin';
import corsPlugin from './plugins/cors.plugin';
import multipartPlugin from './plugins/multipart.plugin';
import swaggerPlugin from './plugins/swagger.plugin';

// Route modules
import authRoutes from './modules/auth/auth.routes';
import usersRoutes from './modules/users/users.routes';
import conversationsRoutes from './modules/conversations/conversations.routes';
import messagingRoutes from './modules/messaging/messaging.routes';
import mediaRoutes from './modules/media/media.routes';
import storiesRoutes, { userHighlightsRoute } from './modules/stories/stories.routes';
import snapsRoutes from './modules/snaps/snaps.routes';
import postsRoutes, { userPostsRoute, hashtagPostsRoute } from './modules/posts/posts.routes';
import feedRoutes from './modules/feed/feed.routes';
import searchRoutes from './modules/search/search.routes';
import notificationsRoutes from './modules/notifications/notifications.routes';

export const buildApp = async (): Promise<FastifyInstance> => {
  const fastify = Fastify({
    logger: {
      level: env.LOG_LEVEL === 'silent' ? 'silent' : env.LOG_LEVEL,
      ...(env.NODE_ENV === 'development'
        ? {
            transport: {
              target: 'pino-pretty',
              options: {
                colorize: true,
                translateTime: 'HH:MM:ss Z',
                ignore: 'pid,hostname',
              },
            },
          }
        : {}),
      redact: {
        paths: pinoRedactPaths,
        censor: '[REDACTED]',
      },
    },
    genReqId: (req) => {
      const existing = req.headers['x-request-id'];
      if (typeof existing === 'string' && existing) return existing;
      return crypto.randomUUID();
    },
    trustProxy: true,
  });

  // ── Plugins ──────────────────────────────────────────────────────────────────
  await fastify.register(corsPlugin);
  await fastify.register(jwtPlugin);
  await fastify.register(multipartPlugin);
  await fastify.register(swaggerPlugin);

  // ── Hooks ────────────────────────────────────────────────────────────────────
  registerRequestLogger(fastify);
  registerErrorHandler(fastify);

  // ── Health check ─────────────────────────────────────────────────────────────
  fastify.get('/health', { logLevel: 'warn' }, async (_request, reply) => {
    return reply.status(200).send({
      status: 'ok',
      timestamp: new Date().toISOString(),
      version: env.API_VERSION,
      environment: env.NODE_ENV,
    });
  });

  // ── API Routes ────────────────────────────────────────────────────────────────
  const api = `/v1`;

  await fastify.register(authRoutes,          { prefix: `${api}/auth` });
  await fastify.register(usersRoutes,         { prefix: `${api}/users` });
  await fastify.register(userHighlightsRoute, { prefix: `${api}/users` });
  await fastify.register(userPostsRoute,      { prefix: `${api}/users` });
  await fastify.register(conversationsRoutes, { prefix: `${api}/conversations` });
  await fastify.register(messagingRoutes,     { prefix: `${api}/chats` });
  await fastify.register(mediaRoutes,         { prefix: `${api}/media` });
  await fastify.register(storiesRoutes,       { prefix: `${api}/stories` });
  await fastify.register(snapsRoutes,         { prefix: `${api}/snaps` });
  await fastify.register(postsRoutes,         { prefix: `${api}/posts` });
  await fastify.register(hashtagPostsRoute,   { prefix: `${api}/hashtags` });
  await fastify.register(feedRoutes,          { prefix: `${api}/feed` });
  await fastify.register(searchRoutes,        { prefix: `${api}/search` });
  await fastify.register(notificationsRoutes, { prefix: `${api}/notifications` });

  return fastify;
};
