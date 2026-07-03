// backend/src/modules/users/users.service.ts
// Users business logic — profile management, follow/unfollow, block, close friends.

import { prisma } from '../../config/database';
import { cdnUrlOrNull } from '../../utils/mediaUrl';
import {
  NotFoundError,
  ConflictError,
  ForbiddenError,
  BusinessLogicError,
  AlreadyFollowingError,
  FollowRequestPendingError,
  BlockedUserError,
} from '../../utils/errors';
import { ok, err, type Result } from '../../utils/response';
import { buildPaginationMeta, buildCursorWhere } from '../../utils/pagination';
import type { UpdateProfileInput } from './users.schema';
import type { UserProfile } from './users.schema';
import type { PaginatedResult } from '../../types/index';
import type { User } from '@prisma/client';

// ── Profile helpers ───────────────────────────────────────────────────────────

/**
 * Map a Prisma user to a public-facing profile DTO.
 * Enriches with viewer-relative social context (isFollowing, isBlocked, etc.)
 */
const toUserProfile = (
  user: User,
  context?: {
    isFollowing?: boolean;
    isFollowedBy?: boolean;
    followStatus?: string | null;
    isBlocked?: boolean;
    isBlockedBy?: boolean;
  },
): UserProfile => ({
  id: user.id,
  username: user.username,
  displayName: user.displayName,
  bio: user.bio ?? null,
  avatarUrl: cdnUrlOrNull(user.avatarKey),
  followersCount: user.followersCount,
  followingCount: user.followingCount,
  postsCount: user.postsCount,
  isPrivate: user.isPrivate,
  isVerified: user.isVerified,
  isFollowing: context?.isFollowing ?? false,
  isFollowedBy: context?.isFollowedBy ?? false,
  followStatus: context?.followStatus ?? null,
  isBlocked: context?.isBlocked ?? false,
  isBlockedBy: context?.isBlockedBy ?? false,
  createdAt: user.createdAt.toISOString(),
});

// ── Service: own profile ──────────────────────────────────────────────────────

export const getMyProfile = async (userId: string): Promise<Result<UserProfile>> => {
  const user = await prisma.user.findFirst({ where: { id: userId } });
  if (!user) return err(new NotFoundError('User'));
  return ok(toUserProfile(user));
};

export const updateMyProfile = async (
  userId: string,
  input: UpdateProfileInput,
): Promise<Result<UserProfile>> => {
  // Validate username uniqueness if changing
  if (input.username) {
    const existing = await prisma.user.findFirst({
      where: { username: input.username, id: { not: userId } },
    });
    if (existing) {
      return err(new ConflictError('Username is already taken'));
    }
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(input.username && { username: input.username }),
      ...(input.displayName && { displayName: input.displayName }),
      ...(input.bio !== undefined && { bio: input.bio }),
    },
  });

  return ok(toUserProfile(updated));
};

// ── Service: view other users ──────────────────────────────────────────────────

export const getUserById = async (
  viewerId: string,
  targetUserId: string,
): Promise<Result<UserProfile>> => {
  if (viewerId === targetUserId) {
    return getMyProfile(viewerId);
  }

  const [target, followFromViewer, followFromTarget, blockByViewer, blockByTarget] =
    await Promise.all([
      prisma.user.findFirst({ where: { id: targetUserId } }),
      prisma.follow.findFirst({
        where: { followerId: viewerId, followeeId: targetUserId },
      }),
      prisma.follow.findFirst({
        where: { followerId: targetUserId, followeeId: viewerId },
      }),
      prisma.block.findFirst({
        where: { blockerId: viewerId, blockedId: targetUserId },
      }),
      prisma.block.findFirst({
        where: { blockerId: targetUserId, blockedId: viewerId },
      }),
    ]);

  if (!target) return err(new NotFoundError('User'));

  // If the viewer is blocked by the target, return minimal info
  if (blockByTarget) {
    return err(new NotFoundError('User'));
  }

  return ok(
    toUserProfile(target, {
      isFollowing: followFromViewer?.status === 'ACCEPTED',
      isFollowedBy: followFromTarget?.status === 'ACCEPTED',
      followStatus: followFromViewer?.status ?? null,
      isBlocked: !!blockByViewer,
      isBlockedBy: !!blockByTarget,
    }),
  );
};

// ── Service: follow/unfollow ───────────────────────────────────────────────────

export const followUser = async (
  followerId: string,
  followeeId: string,
): Promise<Result<{ status: string }>> => {
  if (followerId === followeeId) {
    return err(new BusinessLogicError('You cannot follow yourself'));
  }

  // Check if blocked
  const block = await prisma.block.findFirst({
    where: {
      OR: [
        { blockerId: followerId, blockedId: followeeId },
        { blockerId: followeeId, blockedId: followerId },
      ],
    },
  });
  if (block) return err(new BlockedUserError());

  // Check existing follow relationship
  const existing = await prisma.follow.findFirst({
    where: { followerId, followeeId },
  });

  if (existing?.status === 'ACCEPTED') {
    return err(new AlreadyFollowingError());
  }
  if (existing?.status === 'PENDING') {
    return err(new FollowRequestPendingError());
  }

  const followee = await prisma.user.findFirst({ where: { id: followeeId } });
  if (!followee) return err(new NotFoundError('User'));

  const status = followee.isPrivate ? 'PENDING' : 'ACCEPTED';

  await prisma.$transaction(async (tx) => {
    await tx.follow.upsert({
      where: { followerId_followeeId: { followerId, followeeId } },
      create: { followerId, followeeId, status },
      update: { status, updatedAt: new Date() },
    });

    // Update counts only for accepted follows
    if (status === 'ACCEPTED') {
      await tx.user.update({
        where: { id: followerId },
        data: { followingCount: { increment: 1 } },
      });
      await tx.user.update({
        where: { id: followeeId },
        data: { followersCount: { increment: 1 } },
      });
    }
  });

  return ok({ status });
};

export const unfollowUser = async (
  followerId: string,
  followeeId: string,
): Promise<Result<void>> => {
  if (followerId === followeeId) {
    return err(new BusinessLogicError('You cannot unfollow yourself'));
  }

  const existing = await prisma.follow.findFirst({
    where: { followerId, followeeId },
  });

  if (!existing) {
    return err(new BusinessLogicError('You are not following this user'));
  }

  await prisma.$transaction(async (tx) => {
    await tx.follow.delete({
      where: { followerId_followeeId: { followerId, followeeId } },
    });

    if (existing.status === 'ACCEPTED') {
      await tx.user.update({
        where: { id: followerId },
        data: { followingCount: { decrement: 1 } },
      });
      await tx.user.update({
        where: { id: followeeId },
        data: { followersCount: { decrement: 1 } },
      });
    }
  });

  return ok(undefined);
};

export const getFollowStatus = async (
  viewerId: string,
  targetUserId: string,
): Promise<Result<{ isFollowing: boolean; status: string | null }>> => {
  const follow = await prisma.follow.findFirst({
    where: { followerId: viewerId, followeeId: targetUserId },
  });
  return ok({
    isFollowing: follow?.status === 'ACCEPTED',
    status: follow?.status ?? null,
  });
};

// ── Service: follow requests ────────────────────────────────────────────────────

export const listFollowRequests = async (
  userId: string,
  cursor: string | null,
  limit: number,
): Promise<Result<PaginatedResult<UserProfile>>> => {
  const cursorClause = buildCursorWhere(cursor);

  const requests = await prisma.follow.findMany({
    where: { followeeId: userId, status: 'PENDING' },
    include: { follower: true },
    orderBy: { createdAt: 'desc' },
    take: limit,
    ...cursorClause,
  });

  const items = requests.map((r) => toUserProfile(r.follower));
  const meta = buildPaginationMeta(items, limit, (item) => item.id);

  return ok({ items, ...meta });
};

export const acceptFollowRequest = async (
  userId: string,
  requesterId: string,
): Promise<Result<void>> => {
  const follow = await prisma.follow.findFirst({
    where: { followerId: requesterId, followeeId: userId, status: 'PENDING' },
  });
  if (!follow) return err(new NotFoundError('Follow request'));

  await prisma.$transaction(async (tx) => {
    await tx.follow.update({
      where: { followerId_followeeId: { followerId: requesterId, followeeId: userId } },
      data: { status: 'ACCEPTED' },
    });
    await tx.user.update({
      where: { id: requesterId },
      data: { followingCount: { increment: 1 } },
    });
    await tx.user.update({
      where: { id: userId },
      data: { followersCount: { increment: 1 } },
    });
  });

  return ok(undefined);
};

export const declineFollowRequest = async (
  userId: string,
  requesterId: string,
): Promise<Result<void>> => {
  const follow = await prisma.follow.findFirst({
    where: { followerId: requesterId, followeeId: userId, status: 'PENDING' },
  });
  if (!follow) return err(new NotFoundError('Follow request'));

  await prisma.follow.delete({
    where: { followerId_followeeId: { followerId: requesterId, followeeId: userId } },
  });

  return ok(undefined);
};

// ── Service: followers/following lists ──────────────────────────────────────────

export const listFollowers = async (
  viewerId: string,
  targetUserId: string,
  cursor: string | null,
  limit: number,
): Promise<Result<PaginatedResult<UserProfile>>> => {
  // Check if target's followers are visible
  const target = await prisma.user.findFirst({ where: { id: targetUserId } });
  if (!target) return err(new NotFoundError('User'));

  if (target.isPrivate && viewerId !== targetUserId) {
    const follow = await prisma.follow.findFirst({
      where: { followerId: viewerId, followeeId: targetUserId, status: 'ACCEPTED' },
    });
    if (!follow) return err(new ForbiddenError('This account is private'));
  }

  const cursorClause = buildCursorWhere(cursor);
  const followers = await prisma.follow.findMany({
    where: { followeeId: targetUserId, status: 'ACCEPTED' },
    include: { follower: true },
    orderBy: { createdAt: 'desc' },
    take: limit,
    ...cursorClause,
  });

  const items = followers.map((f) => toUserProfile(f.follower));
  const meta = buildPaginationMeta(items, limit, (item) => item.id);

  return ok({ items, ...meta });
};

export const listFollowing = async (
  viewerId: string,
  targetUserId: string,
  cursor: string | null,
  limit: number,
): Promise<Result<PaginatedResult<UserProfile>>> => {
  const target = await prisma.user.findFirst({ where: { id: targetUserId } });
  if (!target) return err(new NotFoundError('User'));

  if (target.isPrivate && viewerId !== targetUserId) {
    const follow = await prisma.follow.findFirst({
      where: { followerId: viewerId, followeeId: targetUserId, status: 'ACCEPTED' },
    });
    if (!follow) return err(new ForbiddenError('This account is private'));
  }

  const cursorClause = buildCursorWhere(cursor);
  const following = await prisma.follow.findMany({
    where: { followerId: targetUserId, status: 'ACCEPTED' },
    include: { followee: true },
    orderBy: { createdAt: 'desc' },
    take: limit,
    ...cursorClause,
  });

  const items = following.map((f) => toUserProfile(f.followee));
  const meta = buildPaginationMeta(items, limit, (item) => item.id);

  return ok({ items, ...meta });
};

// ── Service: block/unblock ─────────────────────────────────────────────────────

export const blockUser = async (
  blockerId: string,
  blockedId: string,
): Promise<Result<void>> => {
  if (blockerId === blockedId) {
    return err(new BusinessLogicError('You cannot block yourself'));
  }

  const target = await prisma.user.findFirst({ where: { id: blockedId } });
  if (!target) return err(new NotFoundError('User'));

  await prisma.$transaction(async (tx) => {
    // Create the block
    await tx.block.upsert({
      where: { blockerId_blockedId: { blockerId, blockedId } },
      create: { blockerId, blockedId },
      update: {},
    });

    // Remove any follow relationships in both directions
    await tx.follow.deleteMany({
      where: {
        OR: [
          { followerId: blockerId, followeeId: blockedId },
          { followerId: blockedId, followeeId: blockerId },
        ],
      },
    });
  });

  return ok(undefined);
};

export const unblockUser = async (
  blockerId: string,
  blockedId: string,
): Promise<Result<void>> => {
  const block = await prisma.block.findFirst({
    where: { blockerId, blockedId },
  });
  if (!block) return err(new NotFoundError('Block record'));

  await prisma.block.delete({
    where: { blockerId_blockedId: { blockerId, blockedId } },
  });

  return ok(undefined);
};

export const listBlocked = async (
  userId: string,
  cursor: string | null,
  limit: number,
): Promise<Result<PaginatedResult<UserProfile>>> => {
  const cursorClause = buildCursorWhere(cursor);
  const blocks = await prisma.block.findMany({
    where: { blockerId: userId },
    include: { blocked: true },
    orderBy: { createdAt: 'desc' },
    take: limit,
    ...cursorClause,
  });

  const items = blocks.map((b) => toUserProfile(b.blocked));
  const meta = buildPaginationMeta(items, limit, (item) => item.id);

  return ok({ items, ...meta });
};

// ── Service: close friends ─────────────────────────────────────────────────────

export const addCloseFriend = async (
  ownerId: string,
  friendId: string,
): Promise<Result<void>> => {
  if (ownerId === friendId) {
    return err(new BusinessLogicError('You cannot add yourself as a close friend'));
  }

  // Must be mutual followers
  const follow = await prisma.follow.findFirst({
    where: { followerId: ownerId, followeeId: friendId, status: 'ACCEPTED' },
  });
  if (!follow) {
    return err(new BusinessLogicError('You can only add users you follow as close friends'));
  }

  await prisma.closeFriend.upsert({
    where: { ownerId_friendId: { ownerId, friendId } },
    create: { ownerId, friendId },
    update: {},
  });

  return ok(undefined);
};

export const removeCloseFriend = async (
  ownerId: string,
  friendId: string,
): Promise<Result<void>> => {
  const cf = await prisma.closeFriend.findFirst({ where: { ownerId, friendId } });
  if (!cf) return err(new NotFoundError('Close friend record'));

  await prisma.closeFriend.delete({
    where: { ownerId_friendId: { ownerId, friendId } },
  });

  return ok(undefined);
};

export const listCloseFriends = async (
  userId: string,
  cursor: string | null,
  limit: number,
): Promise<Result<PaginatedResult<UserProfile>>> => {
  const cursorClause = buildCursorWhere(cursor);
  const cfs = await prisma.closeFriend.findMany({
    where: { ownerId: userId },
    include: { friend: true },
    orderBy: { createdAt: 'desc' },
    take: limit,
    ...cursorClause,
  });

  const items = cfs.map((cf) => toUserProfile(cf.friend));
  const meta = buildPaginationMeta(items, limit, (item) => item.id);

  return ok({ items, ...meta });
};

// ── Service: contact discovery ─────────────────────────────────────────────────

/**
 * Given a list of SHA-256 phone hashes from the client's contacts,
 * return matching Blendify users. This allows contact-book discovery
 * without uploading raw phone numbers to the server.
 */
export const suggestContacts = async (
  requestingUserId: string,
  phoneHashes: string[],
): Promise<Result<UserProfile[]>> => {
  // Exclude already-blocked users and self
  const blocked = await prisma.block.findMany({
    where: {
      OR: [
        { blockerId: requestingUserId },
        { blockedId: requestingUserId },
      ],
    },
    select: { blockerId: true, blockedId: true },
  });

  const excludedIds = new Set([
    requestingUserId,
    ...blocked.map((b) => (b.blockerId === requestingUserId ? b.blockedId : b.blockerId)),
  ]);

  const users = await prisma.user.findMany({
    where: {
      phoneHash: { in: phoneHashes },
      id: { notIn: Array.from(excludedIds) },
    },
    take: 100, // safety cap
  });

  return ok(users.map((u) => toUserProfile(u)));
};
