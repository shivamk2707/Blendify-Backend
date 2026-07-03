// backend/src/workers/notification.worker.ts
// BullMQ worker — dequeues push notification jobs and dispatches via FCM.
// Also persists Notification records in the DB for the in-app notification feed.

import { Worker, type Job } from 'bullmq';
import { prisma } from '../config/database';
import { getFirebaseMessaging } from '../config/firebase';
import { QUEUE_NAMES, type NotificationJobData } from '../config/bullmq';

export const startNotificationWorker = (): Worker<NotificationJobData> => {
  const worker = new Worker<NotificationJobData>(
    QUEUE_NAMES.NOTIFICATION,
    async (job: Job<NotificationJobData>) => {      const { userId, type, actorId, entityId, entityType, title, body, data } = job.data;

      // 1. Persist in-app notification record
      await prisma.notification.create({
        data: {
          userId,
          type: type as Parameters<typeof prisma.notification.create>[0]['data']['type'],
          actorId: actorId ?? null,
          entityId: entityId ?? null,
          entityType: entityType ?? null,
          message: body,
        },
      });

      // 2. Get all FCM tokens for this user
      const deviceTokens = await prisma.deviceToken.findMany({
        where: { userId },
        select: { token: true, platform: true },
      });

      if (deviceTokens.length === 0) {
        // User has no registered devices — notification saved to DB only
        return;
      }

      const messaging = getFirebaseMessaging();

      // 3. Send FCM multicast to all user devices
      const tokens = deviceTokens.map((d) => d.token);

      const message = {
        tokens,
        notification: { title, body },
        data: {
          type,
          ...(actorId && { actorId }),
          ...(entityId && { entityId }),
          ...(entityType && { entityType }),
          ...data,
        },
        android: {
          priority: 'high' as const,
          notification: {
            channelId: 'blendify_default',
            sound: 'default',
          },
        },
        apns: {
          payload: {
            aps: {
              sound: 'default',
              badge: 1,
            },
          },
        },
      };

      const response = await messaging.sendEachForMulticast(message);

      // 4. Remove stale FCM tokens that returned registration errors
      const staleTokens: string[] = [];
      response.responses.forEach((resp, idx) => {
        if (
          !resp.success &&
          (resp.error?.code === 'messaging/registration-token-not-registered' ||
            resp.error?.code === 'messaging/invalid-registration-token')
        ) {
          staleTokens.push(tokens[idx] as string);
        }
      });

      if (staleTokens.length > 0) {
        await prisma.deviceToken.deleteMany({
          where: { token: { in: staleTokens } },
        });
      }
    },
    { connection: { url: process.env.REDIS_URL ?? 'redis://localhost:6379' }, concurrency: 10 },
  );

  worker.on('failed', (job, err) => {
    process.stderr.write(
      `Notification worker: job ${job?.id ?? 'unknown'} failed — ${err.message}\n`,
    );
  });

  process.stdout.write('Notification worker: started\n');
  return worker;
};
