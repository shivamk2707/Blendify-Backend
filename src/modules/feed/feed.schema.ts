// backend/src/modules/feed/feed.schema.ts

import { z } from 'zod';

export const FeedQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.string().optional().transform((v) => Math.min(Number(v ?? 20), 50)),
});

export type FeedQuery = z.infer<typeof FeedQuerySchema>;

export const feedJsonSchema = {
  tags: ['feed'],
  summary: 'Get personalized feed (cursor paginated)',
  security: [{ bearerAuth: [] }],
  querystring: {
    type: 'object',
    properties: {
      cursor: { type: 'string' },
      limit: { type: 'string' },
    },
  },
};

export const reelsFeedJsonSchema = {
  tags: ['feed'],
  summary: 'Get reels-only feed',
  security: [{ bearerAuth: [] }],
};
