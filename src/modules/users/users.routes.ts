// backend/src/modules/users/users.routes.ts
// Users route registration.

import type { FastifyInstance } from 'fastify';
import { authenticate } from '../../middleware/auth.middleware';
import * as C from './users.controller';
import {
  getMeJsonSchema,
  updateMeJsonSchema,
  getUserJsonSchema,
  followUserJsonSchema,
  unfollowUserJsonSchema,
  blockUserJsonSchema,
  listFollowersJsonSchema,
  listFollowingJsonSchema,
  suggestContactsJsonSchema,
} from './users.schema';

export default async function usersRoutes(fastify: FastifyInstance): Promise<void> {
  // All users routes require authentication
  fastify.addHook('preHandler', authenticate);

  // ── Own profile ─────────────────────────────────────────────────────────────
  fastify.get('/me', { schema: getMeJsonSchema }, C.getMe);
  fastify.put('/me', { schema: updateMeJsonSchema }, C.updateMe);

  // ── Other users ─────────────────────────────────────────────────────────────
  fastify.get('/:id', { schema: getUserJsonSchema }, C.getUserById);
  fastify.get('/:id/followers', { schema: listFollowersJsonSchema }, C.listFollowers);
  fastify.get('/:id/following', { schema: listFollowingJsonSchema }, C.listFollowing);

  // ── Follow actions ───────────────────────────────────────────────────────────
  fastify.post('/:id/follow', { schema: followUserJsonSchema }, C.followUser);
  fastify.delete('/:id/follow', { schema: unfollowUserJsonSchema }, C.unfollowUser);
  fastify.get('/:id/follow-status', {}, C.getFollowStatus);

  // ── Follow requests ──────────────────────────────────────────────────────────
  fastify.get('/follow-requests', {}, C.listFollowRequests);
  fastify.post('/follow-requests/:id/accept', {}, C.acceptFollowRequest);
  fastify.delete('/follow-requests/:id', {}, C.declineFollowRequest);

  // ── Block / Unblock ──────────────────────────────────────────────────────────
  fastify.post('/:id/block', { schema: blockUserJsonSchema }, C.blockUser);
  fastify.delete('/:id/block', {}, C.unblockUser);
  fastify.get('/blocked', {}, C.listBlocked);

  // ── Close friends ────────────────────────────────────────────────────────────
  fastify.post('/close-friends/:id', {}, C.addCloseFriend);
  fastify.delete('/close-friends/:id', {}, C.removeCloseFriend);
  fastify.get('/close-friends', {}, C.listCloseFriends);

  // ── Contact discovery ────────────────────────────────────────────────────────
  fastify.post('/contacts/suggest', { schema: suggestContactsJsonSchema }, C.suggestContacts);
}
