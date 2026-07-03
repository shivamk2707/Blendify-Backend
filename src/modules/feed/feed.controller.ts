// backend/src/modules/feed/feed.controller.ts

import type { FastifyRequest, FastifyReply } from 'fastify';
import * as FeedService from './feed.service';
import { successResponse } from '../../utils/response';
import { parsePaginationParams } from '../../utils/pagination';

export const getFeed = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const { cursor, limit } = parsePaginationParams(request.query as Record<string, string>);
  const result = await FeedService.getFeed(request.user.id, cursor, limit);
  if (!result.ok) throw result.error;
  const { items, nextCursor, hasMore } = result.data;
  return reply.status(200).send(successResponse(items, { cursor: null, nextCursor, hasMore }));
};

export const getReelsFeed = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const { cursor, limit } = parsePaginationParams(request.query as Record<string, string>);
  const result = await FeedService.getReelsFeed(request.user.id, cursor, limit);
  if (!result.ok) throw result.error;
  const { items, nextCursor, hasMore } = result.data;
  return reply.status(200).send(successResponse(items, { cursor: null, nextCursor, hasMore }));
};
