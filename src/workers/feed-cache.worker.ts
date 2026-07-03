// backend/src/workers/feed-cache.worker.ts
// BullMQ worker — regenerates the Redis feed cache for affected users
// when a new post is created, deleted, or when a follow relationship changes.

import { Worker, type Job } from 'bullmq';
import { prisma } from '../config/database';
import { regenerateFeedCache, invalidateFeedCache } from '../modules/feed/feed.service';
import { QUEUE_NAMES, type FeedCacheJobData } from '../config/bullmq';

export const startFeedCacheWorker = (): Worker<FeedCacheJobData> => {
  const worker = new Worker<FeedCacheJobData>(
    QUEUE_NAMES.FEED_CACHE,
    async (job: Job<FeedCacheJobData>) => {
      const { userId, reason, actorId } = job.data;

      switch (reason) {
        case 'new_post':
        case 'delete_post': {
          // Invalidate feed for all followers of the post author
          // so they get fresh content on next fetch
          const followers = await prisma.follow.findMany({
            where: { followeeId: userId, status: 'ACCEPTED' },
            select: { followerId: true },
          });

          // Invalidate in parallel (don't regenerate — lazy regen on next request)
          await Promise.all([
            invalidateFeedCache(userId),
            ...followers.map((f) => invalidateFeedCache(f.followerId)),
          ]);
          break;
        }

        case 'follow': {
          // When user A follows user B, regenerate A's feed to include B's posts
          if (actorId) {
            await regenerateFeedCache(actorId);
          }
          break;
        }

        case 'unfollow': {
          // When user A unfollows user B, invalidate A's feed (rebuild lazily)
          if (actorId) {
            await invalidateFeedCache(actorId);
          }
          break;
        }
      }
    },
    {
      connection: { url: process.env.REDIS_URL ?? 'redis://localhost:6379' },
      concurrency: 20,
    },
  );

  worker.on('failed', (job, error) => {
    process.stderr.write(
      `Feed cache worker: job ${job?.id ?? 'unknown'} failed — ${error.message}\n`,
    );
  });

  process.stdout.write('Feed cache worker: started\n');
  return worker;
};
