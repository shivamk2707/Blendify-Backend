// backend/src/workers/snap-expiry.worker.ts
// BullMQ worker — marks expired snaps and deletes their S3 media objects.

import { Worker, type Job } from 'bullmq';
import { prisma } from '../config/database';
import { deleteS3Object } from '../config/s3';
import { QUEUE_NAMES, type SnapExpiryJobData } from '../config/bullmq';

export const startSnapExpiryWorker = (): Worker<SnapExpiryJobData> => {
  const worker = new Worker<SnapExpiryJobData>(
    QUEUE_NAMES.SNAP_EXPIRY,
    async (job: Job<SnapExpiryJobData>) => {
      const { snapId, mediaKey } = job.data;

      const snap = await prisma.snap.findFirst({ where: { id: snapId } });

      // Only expire if still in SENT or DELIVERED state (not opened)
      if (snap && snap.status !== 'OPENED') {
        await prisma.snap.update({
          where: { id: snapId },
          data: { status: 'EXPIRED', deletedAt: new Date() },
        });
      }

      // Always delete the media to free S3 storage
      await deleteS3Object(mediaKey).catch((err: Error) => {
        process.stderr.write(`Snap expiry: failed to delete S3 key ${mediaKey} — ${err.message}\n`);
      });
    },
    { connection: { url: process.env.REDIS_URL ?? 'redis://localhost:6379' }, concurrency: 20 },
  );

  worker.on('failed', (job, error) => {
    process.stderr.write(`Snap expiry worker: job ${job?.id ?? 'unknown'} failed — ${error.message}\n`);
  });

  process.stdout.write('Snap expiry worker: started\n');
  return worker;
};
