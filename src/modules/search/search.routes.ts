// backend/src/modules/search/search.routes.ts

import type { FastifyInstance } from 'fastify';
import { authenticate } from '../../middleware/auth.middleware';
import { search, autocomplete } from './search.controller';
import { searchJsonSchema, autocompleteJsonSchema } from './search.schema';

export default async function searchRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);
  fastify.get('/', { schema: searchJsonSchema }, search);
  fastify.get('/autocomplete', { schema: autocompleteJsonSchema }, autocomplete);
}
