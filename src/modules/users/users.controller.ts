// backend/src/modules/users/users.controller.ts
// Users route handlers — parse request, call service, format response.

import type { FastifyRequest, FastifyReply } from 'fastify';
import * as UsersService from './users.service';
import {
  UpdateProfileSchema,
  UserIdParamSchema,
  PaginationQuerySchema,
  PhoneHashListSchema,
  FollowRequestIdSchema,
} from './users.schema';
import { successResponse } from '../../utils/response';
import { ValidationError } from '../../utils/errors';
import { parsePaginationParams } from '../../utils/pagination';

// ── Own profile ───────────────────────────────────────────────────────────────

export const getMe = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const result = await UsersService.getMyProfile(request.user.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse(result.data));
};

export const updateMe = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const parsed = UpdateProfileSchema.safeParse(request.body);
  if (!parsed.success) {
    throw new ValidationError('Invalid profile data', parsed.error.flatten().fieldErrors as Record<string, unknown>);
  }

  const result = await UsersService.updateMyProfile(request.user.id, parsed.data);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse(result.data));
};

// ── Other user profiles ───────────────────────────────────────────────────────

export const getUserById = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = UserIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid user ID');

  const result = await UsersService.getUserById(request.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse(result.data));
};

// ── Follow / Unfollow ─────────────────────────────────────────────────────────

export const followUser = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = UserIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid user ID');

  const result = await UsersService.followUser(request.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse(result.data));
};

export const unfollowUser = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = UserIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid user ID');

  const result = await UsersService.unfollowUser(request.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(204).send();
};

export const getFollowStatus = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = UserIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid user ID');

  const result = await UsersService.getFollowStatus(request.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse(result.data));
};

// ── Follow requests ───────────────────────────────────────────────────────────

export const listFollowRequests = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const { cursor, limit } = parsePaginationParams(request.query as Record<string, string>);
  const result = await UsersService.listFollowRequests(request.user.id, cursor, limit);
  if (!result.ok) throw result.error;

  const { items, nextCursor, hasMore } = result.data;
  return reply.status(200).send(
    successResponse(items, { cursor: null, nextCursor, hasMore }),
  );
};

export const acceptFollowRequest = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = FollowRequestIdSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid request ID');

  const result = await UsersService.acceptFollowRequest(request.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse({ message: 'Follow request accepted' }));
};

export const declineFollowRequest = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = FollowRequestIdSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid request ID');

  const result = await UsersService.declineFollowRequest(request.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(204).send();
};

// ── Followers / Following lists ───────────────────────────────────────────────

export const listFollowers = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = UserIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid user ID');

  const { cursor, limit } = parsePaginationParams(request.query as Record<string, string>);
  const result = await UsersService.listFollowers(request.user.id, params.data.id, cursor, limit);
  if (!result.ok) throw result.error;

  const { items, nextCursor, hasMore } = result.data;
  return reply.status(200).send(
    successResponse(items, { cursor: null, nextCursor, hasMore }),
  );
};

export const listFollowing = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = UserIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid user ID');

  const { cursor, limit } = parsePaginationParams(request.query as Record<string, string>);
  const result = await UsersService.listFollowing(request.user.id, params.data.id, cursor, limit);
  if (!result.ok) throw result.error;

  const { items, nextCursor, hasMore } = result.data;
  return reply.status(200).send(
    successResponse(items, { cursor: null, nextCursor, hasMore }),
  );
};

// ── Block / Unblock ───────────────────────────────────────────────────────────

export const blockUser = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = UserIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid user ID');

  const result = await UsersService.blockUser(request.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse({ message: 'User blocked' }));
};

export const unblockUser = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = UserIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid user ID');

  const result = await UsersService.unblockUser(request.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(204).send();
};

export const listBlocked = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const { cursor, limit } = parsePaginationParams(request.query as Record<string, string>);
  const result = await UsersService.listBlocked(request.user.id, cursor, limit);
  if (!result.ok) throw result.error;

  const { items, nextCursor, hasMore } = result.data;
  return reply.status(200).send(
    successResponse(items, { cursor: null, nextCursor, hasMore }),
  );
};

// ── Close friends ─────────────────────────────────────────────────────────────

export const addCloseFriend = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = UserIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid user ID');

  const result = await UsersService.addCloseFriend(request.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse({ message: 'Added to close friends' }));
};

export const removeCloseFriend = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const params = UserIdParamSchema.safeParse(request.params);
  if (!params.success) throw new ValidationError('Invalid user ID');

  const result = await UsersService.removeCloseFriend(request.user.id, params.data.id);
  if (!result.ok) throw result.error;
  return reply.status(204).send();
};

export const listCloseFriends = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const { cursor, limit } = parsePaginationParams(request.query as Record<string, string>);
  const result = await UsersService.listCloseFriends(request.user.id, cursor, limit);
  if (!result.ok) throw result.error;

  const { items, nextCursor, hasMore } = result.data;
  return reply.status(200).send(
    successResponse(items, { cursor: null, nextCursor, hasMore }),
  );
};

// ── Contact suggestions ───────────────────────────────────────────────────────

export const suggestContacts = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
  const parsed = PhoneHashListSchema.safeParse(request.body);
  if (!parsed.success) {
    throw new ValidationError('Invalid phone hash list', parsed.error.flatten().fieldErrors as Record<string, unknown>);
  }

  const result = await UsersService.suggestContacts(request.user.id, parsed.data.phoneHashes);
  if (!result.ok) throw result.error;
  return reply.status(200).send(successResponse(result.data));
};
