// backend/src/plugins/jwt.plugin.ts
// Fastify JWT plugin wrapper — RS256 asymmetric keys.

import fp from 'fastify-plugin';
import fastifyJwt from '@fastify/jwt';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { env } from '../config/env';

export default fp(async (fastify: FastifyInstance) => {
  await fastify.register(fastifyJwt, {
    secret: {
      private: env.JWT_ACCESS_PRIVATE_KEY.replace(/\\n/g, '\n'),
      public: env.JWT_ACCESS_PUBLIC_KEY.replace(/\\n/g, '\n'),
    },
    sign: {
      algorithm: 'RS256',
      expiresIn: env.JWT_ACCESS_EXPIRES_IN,
    },
    verify: {
      algorithms: ['RS256'],
    },
  });

  // Decorate with authenticate helper used as a preHandler hook on protected routes
  fastify.decorate(
    'authenticate',
    async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
      await request.jwtVerify();
    },
  );
});
