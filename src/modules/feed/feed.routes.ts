// backend/src/modules/feed/feed.routes.ts

import type { FastifyInstance } from 'fastify';
import { authenticate } from '../../middleware/auth.middleware';
import { getFeed, getReelsFeed } from './feed.controller';
import { feedJsonSchema, reelsFeedJsonSchema } from './feed.schema';

export default async function feedRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);
  fastify.get('/', { schema: feedJsonSchema }, getFeed);
  fastify.get('/reels', { schema: reelsFeedJsonSchema }, getReelsFeed);
}
