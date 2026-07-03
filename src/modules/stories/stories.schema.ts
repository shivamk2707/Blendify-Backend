// backend/src/modules/stories/stories.schema.ts

import { z } from 'zod';

export const CreateStorySchema = z.object({
  mediaKey: z.string().min(1, 'Media key is required'),
  mediaType: z.enum(['IMAGE', 'VIDEO']),
  audience: z.enum(['PUBLIC', 'FOLLOWERS', 'CLOSE_FRIENDS']).default('FOLLOWERS'),
  duration: z.number().int().min(1).max(60).default(5),
});

export const StoryIdParamSchema = z.object({
  id: z.string().uuid('Invalid story ID'),
});

export const CreateHighlightSchema = z.object({
  title: z.string().min(1).max(15),
  coverKey: z.string().optional(),
  storyIds: z.array(z.string().uuid()).min(1).max(100),
});

export const UpdateHighlightSchema = z.object({
  title: z.string().min(1).max(15).optional(),
  coverKey: z.string().optional(),
  addStoryIds: z.array(z.string().uuid()).optional(),
  removeStoryIds: z.array(z.string().uuid()).optional(),
});

export const HighlightIdParamSchema = z.object({
  id: z.string().uuid('Invalid highlight ID'),
});

export type CreateStoryInput = z.infer<typeof CreateStorySchema>;
export type CreateHighlightInput = z.infer<typeof CreateHighlightSchema>;
export type UpdateHighlightInput = z.infer<typeof UpdateHighlightSchema>;

export const StoryDtoSchema = z.object({
  id: z.string(),
  authorId: z.string(),
  authorUsername: z.string(),
  authorAvatarUrl: z.string().nullable(),
  mediaUrl: z.string(),
  mediaType: z.enum(['IMAGE', 'VIDEO']),
  audience: z.string(),
  duration: z.number(),
  viewCount: z.number(),
  hasViewed: z.boolean(),
  expiresAt: z.string(),
  createdAt: z.string(),
});

export const StoryFeedItemSchema = z.object({
  userId: z.string(),
  username: z.string(),
  avatarUrl: z.string().nullable(),
  hasUnviewed: z.boolean(),
  stories: z.array(StoryDtoSchema),
});

export type StoryDto = z.infer<typeof StoryDtoSchema>;
export type StoryFeedItem = z.infer<typeof StoryFeedItemSchema>;

// Fastify JSON schemas
export const createStoryJsonSchema = {
  tags: ['stories'],
  summary: 'Create a story',
  security: [{ bearerAuth: [] }],
  body: {
    type: 'object',
    required: ['mediaKey', 'mediaType'],
    properties: {
      mediaKey: { type: 'string' },
      mediaType: { type: 'string', enum: ['IMAGE', 'VIDEO'] },
      audience: { type: 'string' },
      duration: { type: 'number' },
    },
  },
};

export const storyFeedJsonSchema = {
  tags: ['stories'],
  summary: 'Get active stories from followed users',
  security: [{ bearerAuth: [] }],
};

export const storyViewersJsonSchema = {
  tags: ['stories'],
  summary: 'Get story viewer list',
  security: [{ bearerAuth: [] }],
};
