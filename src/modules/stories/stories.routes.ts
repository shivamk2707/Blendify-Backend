// backend/src/modules/stories/stories.routes.ts

import type { FastifyInstance } from 'fastify';
import { authenticate } from '../../middleware/auth.middleware';
import * as C from './stories.controller';
import { createStoryJsonSchema, storyFeedJsonSchema, storyViewersJsonSchema } from './stories.schema';

export default async function storiesRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // GET /v1/stories — alias for /feed (Flutter app calls this)
  fastify.get('/', { schema: storyFeedJsonSchema }, C.getStoryFeed);
  fastify.get('/feed', { schema: storyFeedJsonSchema }, C.getStoryFeed);
  fastify.post('/', { schema: createStoryJsonSchema }, C.createStory);
  fastify.delete('/:id', {}, C.deleteStory);
  fastify.post('/:id/view', {}, C.viewStory);
  fastify.get('/:id/viewers', { schema: storyViewersJsonSchema }, C.getStoryViewers);

  // Highlights (nested under stories for simplicity)
  fastify.post('/highlights', {}, C.createHighlight);
  fastify.put('/highlights/:id', {}, C.updateHighlight);
  fastify.delete('/highlights/:id', {}, C.deleteHighlight);
}

export async function userHighlightsRoute(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);
  // GET /v1/users/:id/highlights
  fastify.get('/:id/highlights', {}, C.getUserHighlights);
}
