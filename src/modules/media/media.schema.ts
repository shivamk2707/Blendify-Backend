// backend/src/modules/media/media.schema.ts

import { z } from 'zod';

const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'audio/mpeg',
  'audio/mp4',
  'audio/aac',
] as const;

export const PresignUploadSchema = z.object({
  fileName: z.string().min(1).max(255),
  mimeType: z.enum(ALLOWED_MIME_TYPES, {
    errorMap: () => ({ message: `Unsupported file type. Allowed: ${ALLOWED_MIME_TYPES.join(', ')}` }),
  }),
  // Feature context helps build the correct S3 key path
  context: z.enum(['avatar', 'post', 'story', 'snap', 'message', 'highlight', 'group_avatar']),
  // For post/carousel, which index (0-based)
  index: z.number().int().min(0).max(9).optional().default(0),
});

export const ConfirmUploadSchema = z.object({
  uploadId: z.string().uuid('Invalid upload ID'),
  // Final intended use — triggers different processing pipelines
  purpose: z.enum(['avatar', 'post_image', 'post_video', 'story', 'snap', 'message', 'reel']),
});

export type PresignUploadInput = z.infer<typeof PresignUploadSchema>;
export type ConfirmUploadInput = z.infer<typeof ConfirmUploadSchema>;

export const presignJsonSchema = {
  tags: ['media'],
  summary: 'Get S3 presigned upload URL',
  security: [{ bearerAuth: [] }],
  body: {
    type: 'object',
    required: ['fileName', 'mimeType', 'context'],
    properties: {
      fileName: { type: 'string' },
      mimeType: { type: 'string' },
      context: { type: 'string' },
      index: { type: 'number' },
    },
  },
  response: {
    200: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: {
          type: 'object',
          properties: {
            uploadId: { type: 'string' },
            uploadUrl: { type: 'string' },
            s3Key: { type: 'string' },
            expiresIn: { type: 'number' },
          },
        },
      },
    },
  },
};

export const confirmJsonSchema = {
  tags: ['media'],
  summary: 'Confirm upload complete and trigger processing',
  security: [{ bearerAuth: [] }],
  body: {
    type: 'object',
    required: ['uploadId', 'purpose'],
    properties: {
      uploadId: { type: 'string' },
      purpose: { type: 'string' },
    },
  },
};
