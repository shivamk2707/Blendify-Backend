// backend/src/modules/posts/posts.routes.ts

import type { FastifyInstance } from 'fastify';
import { authenticate } from '../../middleware/auth.middleware';
import * as C from './posts.controller';
import {
  createPostJsonSchema, getPostJsonSchema, listPostsJsonSchema,
  listCommentsJsonSchema, savedPostsJsonSchema,
} from './posts.schema';

export default async function postsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  // Post CRUD
  fastify.post('/', { schema: createPostJsonSchema }, C.createPost);
  fastify.get('/saved', { schema: savedPostsJsonSchema }, C.getSavedPosts);
  fastify.get('/:id', { schema: getPostJsonSchema }, C.getPostById);
  fastify.delete('/:id', {}, C.deletePost);

  // Likes
  fastify.post('/:id/like', {}, C.likePost);
  fastify.delete('/:id/like', {}, C.unlikePost);
  fastify.get('/:id/likes', {}, C.getPostLikes);

  // Saves
  fastify.post('/:id/save', {}, C.savePost);
  fastify.delete('/:id/save', {}, C.unsavePost);

  // Comments
  fastify.get('/:id/comments', { schema: listCommentsJsonSchema }, C.getComments);
  fastify.post('/:id/comments', {}, C.createComment);
  fastify.delete('/comments/:commentId', {}, C.deleteComment);
  fastify.post('/comments/:commentId/like', {}, C.likeComment);
  fastify.delete('/comments/:commentId/like', {}, C.unlikeComment);
}

// Separate route plugin for user posts grid and hashtag posts
export async function userPostsRoute(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);
  fastify.get('/:id/posts', { schema: listPostsJsonSchema }, C.getUserPosts);
}

export async function hashtagPostsRoute(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);
  fastify.get('/:tag/posts', {}, C.getHashtagPosts);
}
