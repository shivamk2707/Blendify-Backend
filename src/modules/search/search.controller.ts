// backend/src/modules/search/search.controller.ts

import type { FastifyRequest, FastifyReply } from 'fastify';
import * as SearchService from './search.service';
import { SearchQuerySchema, AutocompleteQuerySchema } from './search.schema';
import { successResponse } from '../../utils/response';
import { ValidationError } from '../../utils/errors';

export const search = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const parsed = SearchQuerySchema.safeParse(request.query);
  if (!parsed.success) {
    throw new ValidationError('Invalid search query', parsed.error.flatten().fieldErrors as Record<string, unknown>);
  }
  const result = await SearchService.search(parsed.data);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse(result.data));
};

export const autocomplete = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const parsed = AutocompleteQuerySchema.safeParse(request.query);
  if (!parsed.success) {
    throw new ValidationError('Invalid autocomplete query');
  }
  const result = await SearchService.autocomplete(parsed.data.q);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse(result.data));
};
