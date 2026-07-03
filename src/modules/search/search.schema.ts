// backend/src/modules/search/search.schema.ts

import { z } from 'zod';

export const SearchQuerySchema = z.object({
  q: z.string().min(1).max(100),
  type: z.enum(['users', 'posts', 'hashtags', 'all']).default('all'),
  cursor: z.string().optional(),
  limit: z.string().optional().transform((v) => Math.min(Number(v ?? 20), 50)),
});

export const AutocompleteQuerySchema = z.object({
  q: z.string().min(1).max(50),
});

export type SearchQuery = z.infer<typeof SearchQuerySchema>;
export type AutocompleteQuery = z.infer<typeof AutocompleteQuerySchema>;

export const searchJsonSchema = {
  tags: ['search'],
  summary: 'Universal search (users, posts, hashtags)',
  security: [{ bearerAuth: [] }],
  querystring: {
    type: 'object',
    required: ['q'],
    properties: {
      q: { type: 'string' },
      type: { type: 'string', enum: ['users', 'posts', 'hashtags', 'all'] },
      cursor: { type: 'string' },
      limit: { type: 'string' },
    },
  },
};

export const autocompleteJsonSchema = {
  tags: ['search'],
  summary: 'Username and hashtag autocomplete',
  security: [{ bearerAuth: [] }],
};
