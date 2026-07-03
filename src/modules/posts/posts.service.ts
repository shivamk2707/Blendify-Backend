// backend/src/modules/posts/posts.service.ts
// Posts business logic — create, like, comment, save, hashtags.

import { prisma } from '../../config/database';
import { cdnUrl, cdnUrlOrNull } from '../../utils/mediaUrl';
import { getSearchIndexQueue, getNotificationQueue } from '../../config/bullmq';
import {
  NotFoundError,
  ForbiddenError,
  ConflictError,
  BusinessLogicError,
} from '../../utils/errors';
import { ok, err, type Result } from '../../utils/response';
import { buildPaginationMeta, buildCursorWhere } from '../../utils/pagination';
import type { CreatePostInput, CreateCommentInput, PostDto, CommentDto } from './posts.schema';
import type { PaginatedResult } from '../../types/index';
import type { Post, Comment, User } from '@prisma/client';

// ── DTO mappers ───────────────────────────────────────────────────────────────

type PostWithRelations = Post & {
  author: User;
  hashtags: { hashtag: { tag: string } }[];
  _count?: { likes: number; comments: number; saves: number };
};

const toPostDto = (
  post: PostWithRelations,
  viewerId: string,
  isLiked: boolean,
  isSaved: boolean,
): PostDto => ({
  id: post.id,
  authorId: post.authorId,
  authorUsername: post.author.username,
  authorAvatarUrl: cdnUrlOrNull(post.author.avatarKey),
  type: post.type,
  caption: post.caption ?? null,
  audience: post.audience,
  mediaUrls: post.mediaKeys.map((k) => cdnUrl(k)),
  thumbnailUrl: cdnUrlOrNull(post.thumbnailKey),
  likesCount: post.likesCount,
  commentsCount: post.commentsCount,
  savesCount: post.savesCount,
  viewsCount: post.viewsCount,
  duration: post.duration ?? null,
  isLiked,
  isSaved,
  hashtags: post.hashtags.map((h) => h.hashtag.tag),
  createdAt: post.createdAt.toISOString(),
});

type CommentWithAuthor = Comment & { author: User; _count?: { replies: number } };

const toCommentDto = (
  comment: CommentWithAuthor,
  isLiked: boolean,
): CommentDto => ({
  id: comment.id,
  postId: comment.postId,
  authorId: comment.authorId,
  authorUsername: comment.author.username,
  authorAvatarUrl: cdnUrlOrNull(comment.author.avatarKey),
  content: comment.content,
  likesCount: comment.likesCount,
  isLiked,
  parentId: comment.parentId ?? null,
  replyCount: comment._count?.replies ?? 0,
  createdAt: comment.createdAt.toISOString(),
});

// ── Post include helper ───────────────────────────────────────────────────────

const postInclude = {
  author: true,
  hashtags: { include: { hashtag: true } },
} as const;

// ── Service: post CRUD ────────────────────────────────────────────────────────

export const createPost = async (
  authorId: string,
  input: CreatePostInput,
): Promise<Result<PostDto>> => {
  const post = await prisma.$transaction(async (tx) => {
    const created = await tx.post.create({
      data: {
        authorId,
        type: input.type,
        caption: input.caption ?? null,
        audience: input.audience,
        mediaKeys: input.mediaKeys,
        duration: input.duration ?? null,
        thumbnailKey: input.thumbnailKey ?? null,
      },
      include: postInclude,
    });

    // Upsert hashtags and link to post
    if (input.hashtags?.length) {
      for (const tag of input.hashtags) {
        const normalised = tag.toLowerCase();
        const hashtag = await tx.hashtag.upsert({
          where: { tag: normalised },
          create: { tag: normalised, postsCount: 1 },
          update: { postsCount: { increment: 1 } },
        });
        await tx.postHashtag.upsert({
          where: { postId_hashtagId: { postId: created.id, hashtagId: hashtag.id } },
          create: { postId: created.id, hashtagId: hashtag.id },
          update: {},
        });
      }
    }

    await tx.user.update({
      where: { id: authorId },
      data: { postsCount: { increment: 1 } },
    });

    return created;
  });

  // Reload with hashtags for the DTO
  const full = await prisma.post.findFirst({
    where: { id: post.id },
    include: postInclude,
  });

  if (!full) return err(new NotFoundError('Post'));

  // Queue Elasticsearch indexing
  const searchQueue = getSearchIndexQueue();
  await searchQueue.add('index', { action: 'index', entity: 'post', entityId: post.id });

  return ok(toPostDto(full as PostWithRelations, authorId, false, false));
};

export const getPostById = async (
  viewerId: string,
  postId: string,
): Promise<Result<PostDto>> => {
  const post = await prisma.post.findFirst({
    where: { id: postId },
    include: postInclude,
  });
  if (!post) return err(new NotFoundError('Post'));

  const [liked, saved] = await Promise.all([
    prisma.postLike.findFirst({ where: { postId, userId: viewerId } }),
    prisma.postSave.findFirst({ where: { postId, userId: viewerId } }),
  ]);

  return ok(toPostDto(post as PostWithRelations, viewerId, !!liked, !!saved));
};

export const deletePost = async (
  userId: string,
  postId: string,
): Promise<Result<void>> => {
  const post = await prisma.post.findFirst({ where: { id: postId } });
  if (!post) return err(new NotFoundError('Post'));
  if (post.authorId !== userId) return err(new ForbiddenError('Cannot delete another user\'s post'));

  await prisma.$transaction([
    prisma.post.update({ where: { id: postId }, data: { deletedAt: new Date() } }),
    prisma.user.update({ where: { id: userId }, data: { postsCount: { decrement: 1 } } }),
  ]);

  // Remove from search index
  const searchQueue = getSearchIndexQueue();
  await searchQueue.add('delete', { action: 'delete', entity: 'post', entityId: postId });

  return ok(undefined);
};

export const getUserPosts = async (
  viewerId: string,
  targetUserId: string,
  cursor: string | null,
  limit: number,
): Promise<Result<PaginatedResult<PostDto>>> => {
  const cursorClause = buildCursorWhere(cursor);

  const posts = await prisma.post.findMany({
    where: { authorId: targetUserId },
    include: postInclude,
    orderBy: { createdAt: 'desc' },
    take: limit,
    ...cursorClause,
  });

  const postIds = posts.map((p) => p.id);
  const [likes, saves] = await Promise.all([
    prisma.postLike.findMany({ where: { postId: { in: postIds }, userId: viewerId }, select: { postId: true } }),
    prisma.postSave.findMany({ where: { postId: { in: postIds }, userId: viewerId }, select: { postId: true } }),
  ]);

  const likedSet = new Set(likes.map((l) => l.postId));
  const savedSet = new Set(saves.map((s) => s.postId));

  const items = posts.map((p) =>
    toPostDto(p as PostWithRelations, viewerId, likedSet.has(p.id), savedSet.has(p.id)),
  );
  const meta = buildPaginationMeta(items, limit, (item) => item.id);

  return ok({ items, ...meta });
};

// ── Service: likes ────────────────────────────────────────────────────────────

export const likePost = async (userId: string, postId: string): Promise<Result<void>> => {
  const post = await prisma.post.findFirst({ where: { id: postId } });
  if (!post) return err(new NotFoundError('Post'));

  const existing = await prisma.postLike.findFirst({ where: { postId, userId } });
  if (existing) return err(new ConflictError('Already liked this post'));

  await prisma.$transaction([
    prisma.postLike.create({ data: { postId, userId } }),
    prisma.post.update({ where: { id: postId }, data: { likesCount: { increment: 1 } } }),
  ]);

  // Notify the post author
  if (post.authorId !== userId) {
    const notifQueue = getNotificationQueue();
    await notifQueue.add('notify', {
      userId: post.authorId,
      type: 'POST_LIKE',
      actorId: userId,
      entityId: postId,
      entityType: 'post',
      title: 'New Like',
      body: 'Someone liked your post',
    });
  }

  return ok(undefined);
};

export const unlikePost = async (userId: string, postId: string): Promise<Result<void>> => {
  const like = await prisma.postLike.findFirst({ where: { postId, userId } });
  if (!like) return err(new BusinessLogicError('You have not liked this post'));

  await prisma.$transaction([
    prisma.postLike.delete({ where: { id: like.id } }),
    prisma.post.update({ where: { id: postId }, data: { likesCount: { decrement: 1 } } }),
  ]);

  return ok(undefined);
};

export const getPostLikes = async (
  postId: string,
  cursor: string | null,
  limit: number,
): Promise<Result<PaginatedResult<{ userId: string; username: string; avatarUrl: string | null }>>> => {
  const post = await prisma.post.findFirst({ where: { id: postId } });
  if (!post) return err(new NotFoundError('Post'));

  const cursorClause = buildCursorWhere(cursor);
  const likes = await prisma.postLike.findMany({
    where: { postId },
    include: { user: { select: { id: true, username: true, avatarKey: true } } },
    orderBy: { createdAt: 'desc' },
    take: limit,
    ...cursorClause,
  });

  const items = likes.map((l) => ({
    userId: l.userId,
    username: l.user.username,
    avatarUrl: cdnUrlOrNull(l.user.avatarKey),
  }));
  const meta = buildPaginationMeta(items, limit, (item) => item.userId);

  return ok({ items, ...meta });
};

// ── Service: saves ────────────────────────────────────────────────────────────

export const savePost = async (userId: string, postId: string): Promise<Result<void>> => {
  const post = await prisma.post.findFirst({ where: { id: postId } });
  if (!post) return err(new NotFoundError('Post'));

  const existing = await prisma.postSave.findFirst({ where: { postId, userId } });
  if (existing) return err(new ConflictError('Already saved this post'));

  await prisma.$transaction([
    prisma.postSave.create({ data: { postId, userId } }),
    prisma.post.update({ where: { id: postId }, data: { savesCount: { increment: 1 } } }),
  ]);

  return ok(undefined);
};

export const unsavePost = async (userId: string, postId: string): Promise<Result<void>> => {
  const save = await prisma.postSave.findFirst({ where: { postId, userId } });
  if (!save) return err(new BusinessLogicError('You have not saved this post'));

  await prisma.$transaction([
    prisma.postSave.delete({ where: { id: save.id } }),
    prisma.post.update({ where: { id: postId }, data: { savesCount: { decrement: 1 } } }),
  ]);

  return ok(undefined);
};

export const getSavedPosts = async (
  userId: string,
  cursor: string | null,
  limit: number,
): Promise<Result<PaginatedResult<PostDto>>> => {
  const cursorClause = buildCursorWhere(cursor);

  const saves = await prisma.postSave.findMany({
    where: { userId },
    include: { post: { include: postInclude } },
    orderBy: { createdAt: 'desc' },
    take: limit,
    ...cursorClause,
  });

  const postIds = saves.map((s) => s.postId);
  const likes = await prisma.postLike.findMany({
    where: { postId: { in: postIds }, userId },
    select: { postId: true },
  });
  const likedSet = new Set(likes.map((l) => l.postId));

  const items = saves
    .filter((s) => s.post && !s.post.deletedAt)
    .map((s) => toPostDto(s.post as PostWithRelations, userId, likedSet.has(s.postId), true));

  const meta = buildPaginationMeta(items, limit, (item) => item.id);

  return ok({ items, ...meta });
};

// ── Service: comments ─────────────────────────────────────────────────────────

export const getComments = async (
  viewerId: string,
  postId: string,
  cursor: string | null,
  limit: number,
): Promise<Result<PaginatedResult<CommentDto>>> => {
  const post = await prisma.post.findFirst({ where: { id: postId } });
  if (!post) return err(new NotFoundError('Post'));

  const cursorClause = buildCursorWhere(cursor);

  const comments = await prisma.comment.findMany({
    where: { postId, parentId: null },
    include: {
      author: true,
      _count: { select: { replies: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
    ...cursorClause,
  });

  const commentIds = comments.map((c) => c.id);
  const likes = await prisma.commentLike.findMany({
    where: { commentId: { in: commentIds }, userId: viewerId },
    select: { commentId: true },
  });
  const likedSet = new Set(likes.map((l) => l.commentId));

  const items = comments.map((c) =>
    toCommentDto(c as CommentWithAuthor, likedSet.has(c.id)),
  );
  const meta = buildPaginationMeta(items, limit, (item) => item.id);

  return ok({ items, ...meta });
};

export const createComment = async (
  authorId: string,
  postId: string,
  input: CreateCommentInput,
): Promise<Result<CommentDto>> => {
  const post = await prisma.post.findFirst({ where: { id: postId } });
  if (!post) return err(new NotFoundError('Post'));

  const comment = await prisma.$transaction(async (tx) => {
    const created = await tx.comment.create({
      data: {
        postId,
        authorId,
        content: input.content,
        parentId: input.parentId ?? null,
      },
      include: { author: true, _count: { select: { replies: true } } },
    });
    await tx.post.update({ where: { id: postId }, data: { commentsCount: { increment: 1 } } });
    return created;
  });

  // Notify author
  if (post.authorId !== authorId) {
    const notifQueue = getNotificationQueue();
    await notifQueue.add('notify', {
      userId: post.authorId,
      type: 'POST_COMMENT',
      actorId: authorId,
      entityId: postId,
      entityType: 'post',
      title: 'New Comment',
      body: input.content.slice(0, 100),
    });
  }

  return ok(toCommentDto(comment as CommentWithAuthor, false));
};

export const deleteComment = async (
  userId: string,
  commentId: string,
): Promise<Result<void>> => {
  const comment = await prisma.comment.findFirst({ where: { id: commentId } });
  if (!comment) return err(new NotFoundError('Comment'));
  if (comment.authorId !== userId) return err(new ForbiddenError('Cannot delete another user\'s comment'));

  await prisma.$transaction([
    prisma.comment.update({ where: { id: commentId }, data: { deletedAt: new Date() } }),
    prisma.post.update({ where: { id: comment.postId }, data: { commentsCount: { decrement: 1 } } }),
  ]);

  return ok(undefined);
};

export const likeComment = async (userId: string, commentId: string): Promise<Result<void>> => {
  const comment = await prisma.comment.findFirst({ where: { id: commentId } });
  if (!comment) return err(new NotFoundError('Comment'));

  const existing = await prisma.commentLike.findFirst({ where: { commentId, userId } });
  if (existing) return err(new ConflictError('Already liked this comment'));

  await prisma.$transaction([
    prisma.commentLike.create({ data: { commentId, userId } }),
    prisma.comment.update({ where: { id: commentId }, data: { likesCount: { increment: 1 } } }),
  ]);

  return ok(undefined);
};

export const unlikeComment = async (userId: string, commentId: string): Promise<Result<void>> => {
  const like = await prisma.commentLike.findFirst({ where: { commentId, userId } });
  if (!like) return err(new BusinessLogicError('You have not liked this comment'));

  await prisma.$transaction([
    prisma.commentLike.delete({ where: { id: like.id } }),
    prisma.comment.update({ where: { id: commentId }, data: { likesCount: { decrement: 1 } } }),
  ]);

  return ok(undefined);
};

// ── Service: hashtag posts ─────────────────────────────────────────────────────

export const getHashtagPosts = async (
  viewerId: string,
  tag: string,
  cursor: string | null,
  limit: number,
): Promise<Result<PaginatedResult<PostDto>>> => {
  const hashtag = await prisma.hashtag.findFirst({ where: { tag: tag.toLowerCase() } });
  if (!hashtag) return err(new NotFoundError('Hashtag'));

  const cursorClause = buildCursorWhere(cursor);

  const postHashtags = await prisma.postHashtag.findMany({
    where: { hashtagId: hashtag.id },
    include: { post: { include: postInclude } },
    take: limit,
    ...cursorClause,
  });

  const validPosts = postHashtags.filter((ph) => ph.post && !ph.post.deletedAt);
  const postIds = validPosts.map((ph) => ph.postId);

  const [likes, saves] = await Promise.all([
    prisma.postLike.findMany({ where: { postId: { in: postIds }, userId: viewerId }, select: { postId: true } }),
    prisma.postSave.findMany({ where: { postId: { in: postIds }, userId: viewerId }, select: { postId: true } }),
  ]);

  const likedSet = new Set(likes.map((l) => l.postId));
  const savedSet = new Set(saves.map((s) => s.postId));

  const items = validPosts.map((ph) =>
    toPostDto(ph.post as PostWithRelations, viewerId, likedSet.has(ph.postId), savedSet.has(ph.postId)),
  );
  const meta = buildPaginationMeta(items, limit, (item) => item.id);

  return ok({ items, ...meta });
};
