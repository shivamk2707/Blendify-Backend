// backend/src/modules/media/media.controller.ts

import type { FastifyRequest, FastifyReply } from 'fastify';
import * as MediaService from './media.service';
import { PresignUploadSchema, ConfirmUploadSchema } from './media.schema';
import { successResponse } from '../../utils/response';
import { ValidationError } from '../../utils/errors';

export const presignUpload = async (
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> => {
  const parsed = PresignUploadSchema.safeParse(request.body);
  if (!parsed.success) {
    throw new ValidationError('Invalid upload request', parsed.error.flatten().fieldErrors as Record<string, unknown>);
  }
  const result = await MediaService.presignUpload(request.user.id, parsed.data);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse(result.data));
};

export const confirmUpload = async (
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> => {
  const parsed = ConfirmUploadSchema.safeParse(request.body);
  if (!parsed.success) {
    throw new ValidationError('Invalid confirm request', parsed.error.flatten().fieldErrors as Record<string, unknown>);
  }
  const result = await MediaService.confirmUpload(request.user.id, parsed.data);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse(result.data));
};

export const getUploadStatus = async (
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> => {
  const { uploadId } = request.params as { uploadId: string };
  if (!uploadId) throw new ValidationError('Upload ID is required');
  const result = await MediaService.getUploadStatus(request.user.id, uploadId);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse(result.data));
};
