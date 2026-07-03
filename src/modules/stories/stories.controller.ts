// backend/src/modules/stories/stories.controller.ts

import type { FastifyRequest, FastifyReply } from 'fastify';
import * as StoriesService from './stories.service';
import {
  CreateStorySchema,
  StoryIdParamSchema,
  CreateHighlightSchema,
  UpdateHighlightSchema,
  HighlightIdParamSchema,
} from './stories.schema';
import { successResponse } from '../../utils/response';
import { ValidationError } from '../../utils/errors';
import { parsePaginationParams } from '../../utils/pagination';

export const getStoryFeed = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const result = await StoriesService.getStoryFeed(request.user.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse(result.data));
};

export const createStory = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const parsed = CreateStorySchema.safeParse(request.body);
  if (!parsed.success) throw new ValidationError('Invalid story data', parsed.error.flatten().fieldErrors as Record<string, unknown>);
  const result = await StoriesService.createStory(request.user.id, parsed.data);
  if (!result.ok) throw result.error;
  return reply.status(201).send(successResponse(result.data));
};

export const deleteStory = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = StoryIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid story ID');
  const result = await StoriesService.deleteStory(request.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(204).send();
};

export const viewStory = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = StoryIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid story ID');
  const result = await StoriesService.viewStory(request.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse({ viewed: true }));
};

export const getStoryViewers = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = StoryIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid story ID');
  const { cursor, limit } = parsePaginationParams(request.query as Record<string, string>);
  const result = await StoriesService.getStoryViewers(request.user.id, params.data.id, cursor, limit);
  if (!result.ok) throw result.error;
  const { items, nextCursor, hasMore } = result.data;
  return reply.status(200).send(successResponse(items, { cursor: null, nextCursor, hasMore }));
};

export const getUserHighlights = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const { id } = request.params as { id: string };
  const result = await StoriesService.getUserHighlights(id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse(result.data));
};

export const createHighlight = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const parsed = CreateHighlightSchema.safeParse(request.body);
  if (!parsed.success) throw new ValidationError('Invalid highlight data', parsed.error.flatten().fieldErrors as Record<string, unknown>);
  const result = await StoriesService.createHighlight(request.user.id, parsed.data);
  if (!result.ok) throw result.error;
  return reply.status(201).send(successResponse(result.data));
};

export const updateHighlight = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = HighlightIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid highlight ID');
  const parsed = UpdateHighlightSchema.safeParse(request.body);
  if (!parsed.success) throw new ValidationError('Invalid update data', parsed.error.flatten().fieldErrors as Record<string, unknown>);
  const result = await StoriesService.updateHighlight(request.user.id, params.data.id, parsed.data);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse({ updated: true }));
};

export const deleteHighlight = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = HighlightIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid highlight ID');
  const result = await StoriesService.deleteHighlight(request.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(204).send();
};
