// backend/src/modules/snaps/snaps.routes.ts

import type { FastifyInstance } from 'fastify';
import { authenticate } from '../../middleware/auth.middleware';
import * as C from './snaps.controller';
import { createSnapJsonSchema, getSnapJsonSchema, streaksJsonSchema } from './snaps.schema';

export default async function snapsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  fastify.post('/', { schema: createSnapJsonSchema }, C.createSnap);
  fastify.get('/:id', { schema: getSnapJsonSchema }, C.openSnap);
  fastify.post('/:id/screenshot', {}, C.reportScreenshot);
  fastify.get('/streaks', { schema: streaksJsonSchema }, C.getStreaks);
}
