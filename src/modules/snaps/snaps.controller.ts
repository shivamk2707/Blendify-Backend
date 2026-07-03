// backend/src/modules/snaps/snaps.controller.ts

import type { FastifyRequest, FastifyReply } from 'fastify';
import * as SnapsService from './snaps.service';
import { CreateSnapSchema, SnapIdParamSchema } from './snaps.schema';
import { successResponse } from '../../utils/response';
import { ValidationError } from '../../utils/errors';

export const createSnap = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const parsed = CreateSnapSchema.safeParse(request.body);
  if (!parsed.success) throw new ValidationError('Invalid snap data', parsed.error.flatten().fieldErrors as Record<string, unknown>);
  const result = await SnapsService.createSnap(request.user.id, parsed.data);
  if (!result.ok) throw result.error;
  return reply.status(201).send(successResponse(result.data));
};

export const openSnap = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = SnapIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid snap ID');
  const result = await SnapsService.openSnap(request.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse(result.data));
};

export const reportScreenshot = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = SnapIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid snap ID');
  const result = await SnapsService.reportScreenshot(request.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse({ reported: true }));
};

export const getStreaks = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const result = await SnapsService.getStreaks(request.user.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse(result.data));
};
