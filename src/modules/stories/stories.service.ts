// backend/src/modules/stories/stories.service.ts
// Stories business logic — create, view, expire, highlights.

import { prisma } from '../../config/database';
import { cdnUrl, cdnUrlOrNull } from '../../utils/mediaUrl';
import { getStoryExpiryQueue } from '../../config/bullmq';
import {
  NotFoundError,
  ForbiddenError,
  BusinessLogicError,
} from '../../utils/errors';
import { ok, err, type Result } from '../../utils/response';
import type {
  CreateStoryInput,
  CreateHighlightInput,
  UpdateHighlightInput,
  StoryDto,
  StoryFeedItem,
} from './stories.schema';
import type { Story, User } from '@prisma/client';

// ── Constants ─────────────────────────────────────────────────────────────────

const STORY_TTL_HOURS = 24;

// ── DTO mapper ────────────────────────────────────────────────────────────────

const toStoryDto = (
  story: Story & { author: User },
  viewerIds: Set<string>,
  viewerId: string,
): StoryDto => ({
  id: story.id,
  authorId: story.authorId,
  authorUsername: story.author.username,
  authorAvatarUrl: cdnUrlOrNull(story.author.avatarKey),
  mediaUrl: cdnUrl(story.mediaKey),
  mediaType: story.mediaType,
  audience: story.audience,
  duration: story.duration,
  viewCount: story.viewCount,
  hasViewed: viewerIds.has(viewerId),
  expiresAt: story.expiresAt.toISOString(),
  createdAt: story.createdAt.toISOString(),
});

// ── Service: story CRUD ───────────────────────────────────────────────────────

export const createStory = async (
  authorId: string,
  input: CreateStoryInput,
): Promise<Result<StoryDto>> => {
  const expiresAt = new Date(Date.now() + STORY_TTL_HOURS * 60 * 60 * 1000);

  const author = await prisma.user.findFirst({ where: { id: authorId } });
  if (!author) return err(new NotFoundError('User'));

  const story = await prisma.story.create({
    data: {
      authorId,
      mediaKey: input.mediaKey,
      mediaType: input.mediaType,
      audience: input.audience,
      duration: input.duration,
      expiresAt,
    },
    include: { author: true },
  });

  // Schedule expiry job — fires after 24h to clean up S3 object
  const expiryQueue = getStoryExpiryQueue();
  await expiryQueue.add(
    'expire-story',
    { storyId: story.id, mediaKey: story.mediaKey, authorId },
    { delay: STORY_TTL_HOURS * 60 * 60 * 1000 },
  );

  return ok(toStoryDto(story as Story & { author: User }, new Set(), authorId));
};

export const deleteStory = async (
  userId: string,
  storyId: string,
): Promise<Result<void>> => {
  const story = await prisma.story.findFirst({ where: { id: storyId } });
  if (!story) return err(new NotFoundError('Story'));
  if (story.authorId !== userId) return err(new ForbiddenError('Cannot delete another user\'s story'));

  await prisma.story.update({ where: { id: storyId }, data: { deletedAt: new Date() } });
  return ok(undefined);
};

// ── Service: story feed ───────────────────────────────────────────────────────

export const getStoryFeed = async (
  viewerId: string,
): Promise<Result<StoryFeedItem[]>> => {
  const now = new Date();

  // Get all users the viewer follows
  const following = await prisma.follow.findMany({
    where: { followerId: viewerId, status: 'ACCEPTED' },
    select: { followeeId: true },
  });
  const followeeIds = following.map((f) => f.followeeId);

  // Include viewer's own stories
  const authorIds = Array.from(new Set([viewerId, ...followeeIds]));

  // Fetch active stories for those users
  const stories = await prisma.story.findMany({
    where: {
      authorId: { in: authorIds },
      expiresAt: { gt: now },
    },
    include: { author: true, views: { select: { viewerId: true } } },
    orderBy: { createdAt: 'desc' },
  });

  // Group by author and build feed items
  const byAuthor = new Map<string, typeof stories>();
  for (const story of stories) {
    const list = byAuthor.get(story.authorId) ?? [];
    list.push(story);
    byAuthor.set(story.authorId, list);
  }

  const feedItems: StoryFeedItem[] = [];

  for (const [, authorStories] of byAuthor) {
    const author = (authorStories[0] as typeof stories[0]).author;
    const storyDtos = authorStories.map((s) => {
      const viewerIdsSet = new Set(s.views.map((v) => v.viewerId));
      return toStoryDto(s as Story & { author: User }, viewerIdsSet, viewerId);
    });

    feedItems.push({
      userId: author.id,
      username: author.username,
      avatarUrl: cdnUrlOrNull(author.avatarKey),
      hasUnviewed: storyDtos.some((s) => !s.hasViewed),
      stories: storyDtos,
    });
  }

  // Sort: unviewed first, then by latest story
  feedItems.sort((a, b) => {
    if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
    const latestA = new Date(a.stories[0]?.createdAt ?? 0).getTime();
    const latestB = new Date(b.stories[0]?.createdAt ?? 0).getTime();
    return latestB - latestA;
  });

  return ok(feedItems);
};

export const viewStory = async (
  viewerId: string,
  storyId: string,
): Promise<Result<void>> => {
  const story = await prisma.story.findFirst({ where: { id: storyId } });
  if (!story) return err(new NotFoundError('Story'));
  if (story.expiresAt < new Date()) return err(new BusinessLogicError('Story has expired'));

  // Check audience permissions
  if (story.audience === 'CLOSE_FRIENDS') {
    const isCF = await prisma.closeFriend.findFirst({
      where: { ownerId: story.authorId, friendId: viewerId },
    });
    if (!isCF && story.authorId !== viewerId) return err(new ForbiddenError('This story is for close friends only'));
  }

  if (story.authorId === viewerId) return ok(undefined); // Don't count own views

  // Upsert view (idempotent — can view multiple times but counts once)
  const existing = await prisma.storyView.findFirst({ where: { storyId, viewerId } });
  if (!existing) {
    await prisma.$transaction([
      prisma.storyView.create({ data: { storyId, viewerId } }),
      prisma.story.update({ where: { id: storyId }, data: { viewCount: { increment: 1 } } }),
    ]);
  }

  return ok(undefined);
};

export const getStoryViewers = async (
  userId: string,
  storyId: string,
  cursor: string | null,
  limit: number,
): Promise<Result<{ items: Array<{ userId: string; username: string; avatarUrl: string | null; viewedAt: string }>; nextCursor: string | null; hasMore: boolean }>> => {
  const story = await prisma.story.findFirst({ where: { id: storyId } });
  if (!story) return err(new NotFoundError('Story'));
  if (story.authorId !== userId) return err(new ForbiddenError('Only the author can see viewers'));

  const views = await prisma.storyView.findMany({
    where: { storyId },
    include: { viewer: { select: { id: true, username: true, avatarKey: true } } },
    orderBy: { viewedAt: 'desc' },
    take: limit,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });

  const items = views.map((v) => ({
    userId: v.viewerId,
    username: v.viewer.username,
    avatarUrl: cdnUrlOrNull(v.viewer.avatarKey),
    viewedAt: v.viewedAt.toISOString(),
  }));

  const hasMore = items.length === limit;
  const nextCursor = hasMore && views[views.length - 1] ? views[views.length - 1].id : null;

  return ok({ items, nextCursor, hasMore });
};

// ── Service: highlights ───────────────────────────────────────────────────────

export const getUserHighlights = async (
  userId: string,
): Promise<Result<Array<{ id: string; title: string; coverUrl: string | null; storyCount: number }>>> => {
  const highlights = await prisma.highlight.findMany({
    where: { authorId: userId },
    include: { _count: { select: { stories: true } } },
    orderBy: { createdAt: 'desc' },
  });

  return ok(
    highlights.map((h) => ({
      id: h.id,
      title: h.title,
      coverUrl: cdnUrlOrNull(h.coverKey),
      storyCount: h._count.stories,
    })),
  );
};

export const createHighlight = async (
  authorId: string,
  input: CreateHighlightInput,
): Promise<Result<{ id: string }>> => {
  // Verify all stories belong to this user
  const stories = await prisma.story.findMany({
    where: { id: { in: input.storyIds }, authorId },
    select: { id: true },
  });

  if (stories.length !== input.storyIds.length) {
    return err(new BusinessLogicError('One or more stories not found or not yours'));
  }

  const highlight = await prisma.highlight.create({
    data: {
      authorId,
      title: input.title,
      coverKey: input.coverKey ?? null,
      stories: {
        create: input.storyIds.map((sid) => ({ storyId: sid })),
      },
    },
  });

  return ok({ id: highlight.id });
};

export const updateHighlight = async (
  userId: string,
  highlightId: string,
  input: UpdateHighlightInput,
): Promise<Result<void>> => {
  const highlight = await prisma.highlight.findFirst({ where: { id: highlightId } });
  if (!highlight) return err(new NotFoundError('Highlight'));
  if (highlight.authorId !== userId) return err(new ForbiddenError('Cannot modify another user\'s highlight'));

  await prisma.$transaction(async (tx) => {
    if (input.title || input.coverKey !== undefined) {
      await tx.highlight.update({
        where: { id: highlightId },
        data: {
          ...(input.title && { title: input.title }),
          ...(input.coverKey !== undefined && { coverKey: input.coverKey }),
        },
      });
    }
    if (input.addStoryIds?.length) {
      await tx.highlightStory.createMany({
        data: input.addStoryIds.map((sid) => ({ highlightId, storyId: sid })),
        skipDuplicates: true,
      });
    }
    if (input.removeStoryIds?.length) {
      await tx.highlightStory.deleteMany({
        where: { highlightId, storyId: { in: input.removeStoryIds } },
      });
    }
  });

  return ok(undefined);
};

export const deleteHighlight = async (
  userId: string,
  highlightId: string,
): Promise<Result<void>> => {
  const highlight = await prisma.highlight.findFirst({ where: { id: highlightId } });
  if (!highlight) return err(new NotFoundError('Highlight'));
  if (highlight.authorId !== userId) return err(new ForbiddenError('Cannot delete another user\'s highlight'));

  await prisma.highlight.delete({ where: { id: highlightId } });
  return ok(undefined);
};
