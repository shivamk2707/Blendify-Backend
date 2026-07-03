// backend/src/modules/posts/posts.controller.ts

import type { FastifyRequest, FastifyReply } from 'fastify';
import * as PostsService from './posts.service';
import {
  CreatePostSchema,
  PostIdParamSchema,
  CommentIdParamSchema,
  CreateCommentSchema,
  HashtagParamSchema,
} from './posts.schema';
import { successResponse } from '../../utils/response';
import { ValidationError } from '../../utils/errors';
import { parsePaginationParams } from '../../utils/pagination';

export const createPost = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const parsed = CreatePostSchema.safeParse(req.body);
  if (!parsed.success) throw new ValidationError('Invalid post data', parsed.error.flatten().fieldErrors as Record<string, unknown>);
  const result = await PostsService.createPost(req.user.id, parsed.data);
  if (!result.ok) throw result.error;
  return reply.status(201).send(successResponse(result.data));
};

export const getPostById = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = PostIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ValidationError('Invalid post ID');
  const result = await PostsService.getPostById(req.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse(result.data));
};

export const deletePost = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = PostIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ValidationError('Invalid post ID');
  const result = await PostsService.deletePost(req.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(204).send();
};

export const getUserPosts = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const { id } = req.params as { id: string };
  const { cursor, limit } = parsePaginationParams(req.query as Record<string, string>);
  const result = await PostsService.getUserPosts(req.user.id, id, cursor, limit);
  if (!result.ok) throw result.error;
  const { items, nextCursor, hasMore } = result.data;
  return reply.status(200).send(successResponse(items, { cursor: null, nextCursor, hasMore }));
};

export const likePost = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = PostIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ValidationError('Invalid post ID');
  const result = await PostsService.likePost(req.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse({ liked: true }));
};

export const unlikePost = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = PostIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ValidationError('Invalid post ID');
  const result = await PostsService.unlikePost(req.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(204).send();
};

export const getPostLikes = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = PostIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ValidationError('Invalid post ID');
  const { cursor, limit } = parsePaginationParams(req.query as Record<string, string>);
  const result = await PostsService.getPostLikes(params.data.id, cursor, limit);
  if (!result.ok) throw result.error;
  const { items, nextCursor, hasMore } = result.data;
  return reply.status(200).send(successResponse(items, { cursor: null, nextCursor, hasMore }));
};

export const savePost = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = PostIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ValidationError('Invalid post ID');
  const result = await PostsService.savePost(req.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse({ saved: true }));
};

export const unsavePost = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = PostIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ValidationError('Invalid post ID');
  const result = await PostsService.unsavePost(req.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(204).send();
};

export const getSavedPosts = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const { cursor, limit } = parsePaginationParams(req.query as Record<string, string>);
  const result = await PostsService.getSavedPosts(req.user.id, cursor, limit);
  if (!result.ok) throw result.error;
  const { items, nextCursor, hasMore } = result.data;
  return reply.status(200).send(successResponse(items, { cursor: null, nextCursor, hasMore }));
};

export const getComments = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = PostIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ValidationError('Invalid post ID');
  const { cursor, limit } = parsePaginationParams(req.query as Record<string, string>);
  const result = await PostsService.getComments(req.user.id, params.data.id, cursor, limit);
  if (!result.ok) throw result.error;
  const { items, nextCursor, hasMore } = result.data;
  return reply.status(200).send(successResponse(items, { cursor: null, nextCursor, hasMore }));
};

export const createComment = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = PostIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ValidationError('Invalid post ID');
  const parsed = CreateCommentSchema.safeParse(req.body);
  if (!parsed.success) throw new ValidationError('Invalid comment data', parsed.error.flatten().fieldErrors as Record<string, unknown>);
  const result = await PostsService.createComment(req.user.id, params.data.id, parsed.data);
  if (!result.ok) throw result.error;
  return reply.status(201).send(successResponse(result.data));
};

export const deleteComment = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = CommentIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ValidationError('Invalid comment ID');
  const result = await PostsService.deleteComment(req.user.id, params.data.commentId);
  if (!result.ok) throw result.error;
  return reply.status(204).send();
};

export const likeComment = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = CommentIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ValidationError('Invalid comment ID');
  const result = await PostsService.likeComment(req.user.id, params.data.commentId);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse({ liked: true }));
};

export const unlikeComment = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = CommentIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ValidationError('Invalid comment ID');
  const result = await PostsService.unlikeComment(req.user.id, params.data.commentId);
  if (!result.ok) throw result.error;
  return reply.status(204).send();
};

export const getHashtagPosts = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = HashtagParamSchema.safeParse(req.params);
  if (!params.success) throw new ValidationError('Invalid hashtag');
  const { cursor, limit } = parsePaginationParams(req.query as Record<string, string>);
  const result = await PostsService.getHashtagPosts(req.user.id, params.data.tag, cursor, limit);
  if (!result.ok) throw result.error;
  const { items, nextCursor, hasMore } = result.data;
  return reply.status(200).send(successResponse(items, { cursor: null, nextCursor, hasMore }));
};
