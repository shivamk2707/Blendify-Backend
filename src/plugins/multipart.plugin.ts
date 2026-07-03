// backend/src/plugins/multipart.plugin.ts
// @fastify/multipart for handling file upload streams.
// Note: In production, clients upload directly to S3 via presigned URLs.
// This plugin is used only for small uploads (avatars via form-data).

import fp from 'fastify-plugin';
import fastifyMultipart from '@fastify/multipart';
import type { FastifyInstance } from 'fastify';

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB limit for direct uploads
const MAX_FIELDS = 10;

export default fp(async (fastify: FastifyInstance) => {
  await fastify.register(fastifyMultipart, {
    limits: {
      fileSize: MAX_FILE_SIZE,
      files: 1,
      fields: MAX_FIELDS,
    },
    attachFieldsToBody: false,
  });
});
