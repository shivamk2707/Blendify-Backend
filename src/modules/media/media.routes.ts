// backend/src/modules/media/media.routes.ts

import type { FastifyInstance } from 'fastify';
import fastifyRateLimit from '@fastify/rate-limit';
import { authenticate } from '../../middleware/auth.middleware';
import { presignUpload, confirmUpload, getUploadStatus } from './media.controller';
import { presignJsonSchema, confirmJsonSchema } from './media.schema';

export default async function mediaRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // Tighter rate limit for upload endpoints
  await fastify.register(fastifyRateLimit, {
    max: 20,
    timeWindow: '1 minute',
    keyGenerator: (req) => `rl_upload:${req.ip}`,
    errorResponseBuilder: () => ({
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Upload limit reached. Please wait.' },
    }),
  });

  fastify.post('/presign', { schema: presignJsonSchema }, presignUpload);
  fastify.post('/confirm', { schema: confirmJsonSchema }, confirmUpload);
  fastify.get('/status/:uploadId', {}, getUploadStatus);
}
