// backend/src/plugins/swagger.plugin.ts
// OpenAPI / Swagger documentation auto-generation.
// Available at /documentation in development.

import fp from 'fastify-plugin';
import fastifySwagger from '@fastify/swagger';
import fastifySwaggerUi from '@fastify/swagger-ui';
import type { FastifyInstance } from 'fastify';
import { env } from '../config/env';

export default fp(async (fastify: FastifyInstance) => {
  // Only expose docs in non-production
  if (env.NODE_ENV === 'production') return;

  await fastify.register(fastifySwagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'Blendify API',
        description: 'Blendify Social Super-App Backend API',
        version: '1.0.0',
        contact: {
          name: 'Blendify Engineering',
          email: 'eng@blendify.app',
        },
      },
      servers: [
        {
          url: `http://localhost:${env.PORT}`,
          description: 'Local development',
        },
        {
          url: 'https://api.blendify.app',
          description: 'Production',
        },
      ],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
      security: [{ bearerAuth: [] }],
      tags: [
        { name: 'auth', description: 'Authentication & authorization' },
        { name: 'users', description: 'User profiles & social graph' },
        { name: 'posts', description: 'Posts, likes & comments' },
        { name: 'stories', description: 'Stories & highlights' },
        { name: 'messaging', description: 'Chats & messages' },
        { name: 'snaps', description: 'Disappearing snaps' },
        { name: 'feed', description: 'Personalized feed' },
        { name: 'search', description: 'Search & discovery' },
        { name: 'media', description: 'Media upload & processing' },
        { name: 'notifications', description: 'Push & in-app notifications' },
        { name: 'calls', description: 'Voice & video calls' },
      ],
    },
  });

  await fastify.register(fastifySwaggerUi, {
    routePrefix: '/documentation',
    uiConfig: {
      docExpansion: 'list',
      deepLinking: false,
    },
    staticCSP: true,
    transformStaticCSP: (header) => header,
  });
});
