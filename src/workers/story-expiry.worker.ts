// backend/src/workers/story-expiry.worker.ts
// BullMQ worker — soft-deletes expired stories and cleans up their S3 objects.
// Jobs are enqueued with a 24h delay when a story is created.

import { Worker, type Job } from 'bullmq';
import { prisma } from '../config/database';
import { deleteS3Object } from '../config/s3';
import { QUEUE_NAMES, type StoryExpiryJobData } from '../config/bullmq';

export const startStoryExpiryWorker = (): Worker<StoryExpiryJobData> => {
  const worker = new Worker<StoryExpiryJobData>(
    QUEUE_NAMES.STORY_EXPIRY,
    async (job: Job<StoryExpiryJobData>) => {
      const { storyId, mediaKey } = job.data;

      // Soft-delete the story record
      await prisma.story.update({
        where: { id: storyId },
        data: { deletedAt: new Date() },
      }).catch(() => {
        // Story may already be deleted by user — ignore
      });

      // Delete the S3 media object to free storage
      await deleteS3Object(mediaKey).catch((err: Error) => {
        process.stderr.write(`Story expiry: failed to delete S3 key ${mediaKey} — ${err.message}\n`);
      });
    },
    { connection: { url: process.env.REDIS_URL ?? 'redis://localhost:6379' }, concurrency: 20 },
  );

  worker.on('failed', (job, error) => {
    process.stderr.write(`Story expiry worker: job ${job?.id ?? 'unknown'} failed — ${error.message}\n`);
  });

  process.stdout.write('Story expiry worker: started\n');
  return worker;
};
