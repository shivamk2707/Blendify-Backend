// backend/src/modules/posts/posts.schema.ts

import { z } from 'zod';

export const CreatePostSchema = z.object({
  type: z.enum(['IMAGE', 'VIDEO', 'CAROUSEL', 'REEL', 'TEXT']),
  caption: z.string().max(2200).optional(),
  audience: z.enum(['PUBLIC', 'FOLLOWERS', 'CLOSE_FRIENDS']).default('PUBLIC'),
  mediaKeys: z.array(z.string()).max(10).default([]),
  duration: z.number().int().positive().optional(),
  thumbnailKey: z.string().optional(),
  hashtags: z.array(z.string().regex(/^[a-zA-Z0-9_]+$/)).max(30).optional(),
});

export const PostIdParamSchema = z.object({
  id: z.string().uuid('Invalid post ID'),
});

export const CommentIdParamSchema = z.object({
  commentId: z.string().uuid('Invalid comment ID'),
});

export const CreateCommentSchema = z.object({
  content: z.string().min(1).max(1000),
  parentId: z.string().uuid().optional(),
});

export const HashtagParamSchema = z.object({
  tag: z.string().min(1).max(100),
});

export type CreatePostInput = z.infer<typeof CreatePostSchema>;
export type CreateCommentInput = z.infer<typeof CreateCommentSchema>;

export const PostDtoSchema = z.object({
  id: z.string(),
  authorId: z.string(),
  authorUsername: z.string(),
  authorAvatarUrl: z.string().nullable(),
  type: z.string(),
  caption: z.string().nullable(),
  audience: z.string(),
  mediaUrls: z.array(z.string()),
  thumbnailUrl: z.string().nullable(),
  likesCount: z.number(),
  commentsCount: z.number(),
  savesCount: z.number(),
  viewsCount: z.number(),
  duration: z.number().nullable(),
  isLiked: z.boolean(),
  isSaved: z.boolean(),
  hashtags: z.array(z.string()),
  createdAt: z.string(),
});

export const CommentDtoSchema = z.object({
  id: z.string(),
  postId: z.string(),
  authorId: z.string(),
  authorUsername: z.string(),
  authorAvatarUrl: z.string().nullable(),
  content: z.string(),
  likesCount: z.number(),
  isLiked: z.boolean(),
  parentId: z.string().nullable(),
  replyCount: z.number(),
  createdAt: z.string(),
});

export type PostDto = z.infer<typeof PostDtoSchema>;
export type CommentDto = z.infer<typeof CommentDtoSchema>;

// Fastify JSON schemas
export const createPostJsonSchema = {
  tags: ['posts'],
  summary: 'Create a post',
  security: [{ bearerAuth: [] }],
};
export const getPostJsonSchema = {
  tags: ['posts'],
  summary: 'Get a post by ID',
  security: [{ bearerAuth: [] }],
};
export const listPostsJsonSchema = {
  tags: ['posts'],
  summary: 'Get user post grid',
  security: [{ bearerAuth: [] }],
};
export const listCommentsJsonSchema = {
  tags: ['posts'],
  summary: 'Get comments for a post',
  security: [{ bearerAuth: [] }],
};
export const savedPostsJsonSchema = {
  tags: ['posts'],
  summary: 'Get saved posts',
  security: [{ bearerAuth: [] }],
};
