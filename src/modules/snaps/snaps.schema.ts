// backend/src/modules/snaps/snaps.schema.ts

import { z } from 'zod';

export const CreateSnapSchema = z.object({
  recipientId: z.string().uuid('Invalid recipient ID'),
  mediaKey: z.string().min(1, 'Media key is required'),
  mediaType: z.enum(['IMAGE', 'VIDEO']),
  duration: z.number().int().min(1).max(10).default(5),
  chatId: z.string().uuid().optional(),
});

export const SnapIdParamSchema = z.object({
  id: z.string().uuid('Invalid snap ID'),
});

export type CreateSnapInput = z.infer<typeof CreateSnapSchema>;

export const SnapDtoSchema = z.object({
  id: z.string(),
  senderId: z.string(),
  senderUsername: z.string(),
  senderAvatarUrl: z.string().nullable(),
  mediaType: z.enum(['IMAGE', 'VIDEO']),
  status: z.string(),
  duration: z.number(),
  openedAt: z.string().nullable(),
  expiresAt: z.string(),
  createdAt: z.string(),
  // mediaUrl is only included when the snap is being opened (GET)
  mediaUrl: z.string().optional(),
});

export type SnapDto = z.infer<typeof SnapDtoSchema>;

export const createSnapJsonSchema = {
  tags: ['snaps'],
  summary: 'Send a snap',
  security: [{ bearerAuth: [] }],
  body: {
    type: 'object',
    required: ['recipientId', 'mediaKey', 'mediaType'],
    properties: {
      recipientId: { type: 'string' },
      mediaKey: { type: 'string' },
      mediaType: { type: 'string', enum: ['IMAGE', 'VIDEO'] },
      duration: { type: 'number' },
      chatId: { type: 'string' },
    },
  },
};

export const getSnapJsonSchema = {
  tags: ['snaps'],
  summary: 'Open a snap (marks as opened, returns media URL once)',
  security: [{ bearerAuth: [] }],
  params: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } },
};

export const streaksJsonSchema = {
  tags: ['snaps'],
  summary: 'Get all streak counts with friends',
  security: [{ bearerAuth: [] }],
};
