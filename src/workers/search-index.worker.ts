// backend/src/workers/search-index.worker.ts
// BullMQ worker — indexes/updates/deletes Elasticsearch documents
// for users, posts, and hashtags.

import { Worker, type Job } from 'bullmq';
import { prisma } from '../config/database';
import { esClient, ES_INDICES } from '../config/elasticsearch';
import { QUEUE_NAMES, type SearchIndexJobData } from '../config/bullmq';

export const startSearchIndexWorker = (): Worker<SearchIndexJobData> => {
  const worker = new Worker<SearchIndexJobData>(
    QUEUE_NAMES.SEARCH_INDEX,
    async (job: Job<SearchIndexJobData>) => {
      const { action, entity, entityId } = job.data;

      switch (entity) {
        case 'user':
          await handleUserIndex(action, entityId);
          break;
        case 'post':
          await handlePostIndex(action, entityId);
          break;
        case 'hashtag':
          await handleHashtagIndex(action, entityId);
          break;
      }
    },
    { connection: { url: process.env.REDIS_URL ?? 'redis://localhost:6379' }, concurrency: 10 },
  );

  worker.on('failed', (job, error) => {
    process.stderr.write(`Search index worker: job ${job?.id ?? 'unknown'} failed — ${error.message}\n`);
  });

  process.stdout.write('Search index worker: started\n');
  return worker;
};

// ── Handlers ──────────────────────────────────────────────────────────────────

const handleUserIndex = async (
  action: SearchIndexJobData['action'],
  userId: string,
): Promise<void> => {
  if (action === 'delete') {
    await esClient.delete({ index: ES_INDICES.USERS, id: userId }).catch(() => {});
    return;
  }

  const user = await prisma.user.findFirst({ where: { id: userId } });
  if (!user) return;

  const doc = {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    bio: user.bio,
    avatarKey: user.avatarKey,
    isPrivate: user.isPrivate,
    isVerified: user.isVerified,
    followersCount: user.followersCount,
    createdAt: user.createdAt.toISOString(),
  };

  await esClient.index({ index: ES_INDICES.USERS, id: user.id, body: doc });
};

const handlePostIndex = async (
  action: SearchIndexJobData['action'],
  postId: string,
): Promise<void> => {
  if (action === 'delete') {
    await esClient.delete({ index: ES_INDICES.POSTS, id: postId }).catch(() => {});
    return;
  }

  const post = await prisma.post.findFirst({
    where: { id: postId },
    include: {
      author: { select: { username: true } },
      hashtags: { include: { hashtag: { select: { tag: true } } } },
    },
  });
  if (!post || post.deletedAt) return;

  const doc = {
    id: post.id,
    authorId: post.authorId,
    authorUsername: post.author.username,
    caption: post.caption,
    type: post.type,
    audience: post.audience,
    hashtags: post.hashtags.map((h) => h.hashtag.tag),
    likesCount: post.likesCount,
    createdAt: post.createdAt.toISOString(),
  };

  await esClient.index({ index: ES_INDICES.POSTS, id: post.id, body: doc });
};

const handleHashtagIndex = async (
  action: SearchIndexJobData['action'],
  hashtagId: string,
): Promise<void> => {
  if (action === 'delete') {
    await esClient.delete({ index: ES_INDICES.HASHTAGS, id: hashtagId }).catch(() => {});
    return;
  }

  const hashtag = await prisma.hashtag.findFirst({ where: { id: hashtagId } });
  if (!hashtag) return;

  const doc = {
    id: hashtag.id,
    tag: hashtag.tag,
    postsCount: hashtag.postsCount,
    createdAt: hashtag.createdAt.toISOString(),
  };

  await esClient.index({ index: ES_INDICES.HASHTAGS, id: hashtag.id, body: doc });
};
