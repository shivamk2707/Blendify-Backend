// backend/src/modules/users/users.schema.ts
// Zod schemas for users module request/response shapes.

import { z } from 'zod';

// ── Reusable sub-schemas ──────────────────────────────────────────────────────

export const UserProfileSchema = z.object({
  id: z.string().uuid(),
  username: z.string(),
  displayName: z.string(),
  bio: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  followersCount: z.number(),
  followingCount: z.number(),
  postsCount: z.number(),
  isPrivate: z.boolean(),
  isVerified: z.boolean(),
  isFollowing: z.boolean().optional(),     // viewer's follow status
  isFollowedBy: z.boolean().optional(),    // whether they follow the viewer
  followStatus: z.string().nullable().optional(), // PENDING | ACCEPTED | null
  isBlocked: z.boolean().optional(),
  isBlockedBy: z.boolean().optional(),
  createdAt: z.string().datetime(),
});

// ── Request schemas ──────────────────────────────────────────────────────────

export const UpdateProfileSchema = z.object({
  username: z
    .string()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_\.]+$/, 'Username can only contain letters, numbers, underscores and dots')
    .optional(),
  displayName: z.string().min(1).max(50).optional(),
  bio: z.string().max(160).nullable().optional(),
});

export const UserIdParamSchema = z.object({
  id: z.string().uuid('Invalid user ID format'),
});

export const PaginationQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.string().optional().transform((v) => (v ? Math.min(Number(v), 100) : 20)),
});

export const PhoneHashListSchema = z.object({
  phoneHashes: z
    .array(z.string().length(64, 'Each hash must be a 64-char SHA-256 hex string'))
    .min(1)
    .max(500, 'Maximum 500 hashes per request'),
});

export const FollowRequestIdSchema = z.object({
  id: z.string().uuid('Invalid follow request ID'),
});

// ── Inferred TypeScript types ─────────────────────────────────────────────────

export type UserProfile = z.infer<typeof UserProfileSchema>;
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;
export type UserIdParam = z.infer<typeof UserIdParamSchema>;
export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;
export type PhoneHashListInput = z.infer<typeof PhoneHashListSchema>;

// ── Fastify JSON schemas ──────────────────────────────────────────────────────

const userProfileJsonShape = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    username: { type: 'string' },
    displayName: { type: 'string' },
    bio: { type: 'string', nullable: true },
    avatarUrl: { type: 'string', nullable: true },
    followersCount: { type: 'number' },
    followingCount: { type: 'number' },
    postsCount: { type: 'number' },
    isPrivate: { type: 'boolean' },
    isVerified: { type: 'boolean' },
    isFollowing: { type: 'boolean' },
    followStatus: { type: 'string', nullable: true },
    createdAt: { type: 'string' },
  },
};

export const getMeJsonSchema = {
  tags: ['users'],
  summary: 'Get own profile',
  security: [{ bearerAuth: [] }],
  response: {
    200: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: userProfileJsonShape,
      },
    },
  },
};

export const updateMeJsonSchema = {
  tags: ['users'],
  summary: 'Update own profile',
  security: [{ bearerAuth: [] }],
  body: {
    type: 'object',
    properties: {
      username: { type: 'string' },
      displayName: { type: 'string' },
      bio: { type: 'string', nullable: true },
    },
  },
};

export const getUserJsonSchema = {
  tags: ['users'],
  summary: 'Get public profile by user ID',
  security: [{ bearerAuth: [] }],
  params: {
    type: 'object',
    required: ['id'],
    properties: { id: { type: 'string' } },
  },
};

export const followUserJsonSchema = {
  tags: ['users'],
  summary: 'Follow a user',
  security: [{ bearerAuth: [] }],
  params: {
    type: 'object',
    required: ['id'],
    properties: { id: { type: 'string' } },
  },
};

export const unfollowUserJsonSchema = {
  tags: ['users'],
  summary: 'Unfollow a user',
  security: [{ bearerAuth: [] }],
  params: {
    type: 'object',
    required: ['id'],
    properties: { id: { type: 'string' } },
  },
};

export const blockUserJsonSchema = {
  tags: ['users'],
  summary: 'Block a user',
  security: [{ bearerAuth: [] }],
};

export const listFollowersJsonSchema = {
  tags: ['users'],
  summary: 'List followers (paginated)',
  security: [{ bearerAuth: [] }],
};

export const listFollowingJsonSchema = {
  tags: ['users'],
  summary: 'List following (paginated)',
  security: [{ bearerAuth: [] }],
};

export const suggestContactsJsonSchema = {
  tags: ['users'],
  summary: 'Suggest contacts from phone hash list',
  security: [{ bearerAuth: [] }],
  body: {
    type: 'object',
    required: ['phoneHashes'],
    properties: {
      phoneHashes: { type: 'array', items: { type: 'string' } },
    },
  },
};
