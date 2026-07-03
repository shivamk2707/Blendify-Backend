// backend/src/server.ts
// Entry point — connects all external services, starts HTTP + Socket.io, launches workers.

import { buildApp } from './app';
import { env } from './config/env';
import { prisma } from './config/database';
import { redis } from './config/redis';
import { initFirebase } from './config/firebase';
import { ensureIndices } from './config/elasticsearch';
import { initSocketServer } from './websocket/socket';
import { startNotificationWorker } from './workers/notification.worker';
import { startMediaWorker } from './workers/media.worker';
import { startStoryExpiryWorker } from './workers/story-expiry.worker';
import { startSnapExpiryWorker } from './workers/snap-expiry.worker';
import { startSearchIndexWorker } from './workers/search-index.worker';
import { startFeedCacheWorker } from './workers/feed-cache.worker';

const start = async (): Promise<void> => {
  const app = await buildApp();

  try {
    initFirebase();

    await prisma.$connect();
    app.log.info('PostgreSQL: connected');

    await redis.ping();
    app.log.info('Redis: connected');

    try {
      await ensureIndices();
      app.log.info('Elasticsearch: indices ready');
    } catch (esErr) {
      app.log.warn({ err: esErr }, 'Elasticsearch: indices init failed (non-fatal)');
    }

    await app.listen({ port: env.PORT, host: '0.0.0.0' });
    app.log.info(`🚀 Blendify API  port ${env.PORT}  [${env.NODE_ENV}]`);
    app.log.info(`📖 Docs: http://localhost:${env.PORT}/documentation`);

    initSocketServer(app.server);
    app.log.info('Socket.io: initialized');

    if (env.NODE_ENV !== 'test') {
      startNotificationWorker();
      startMediaWorker();
      startStoryExpiryWorker();
      startSnapExpiryWorker();
      startSearchIndexWorker();
      startFeedCacheWorker();
      app.log.info('BullMQ workers: all 6 started');
    }
  } catch (err) {
    app.log.error(err, 'Startup failed');
    await gracefulShutdown(app);
    process.exit(1);
  }

  const signals: NodeJS.Signals[] = ['SIGTERM', 'SIGINT'];
  signals.forEach((signal) => {
    process.on(signal, () => {
      app.log.info(`${signal} received — shutting down`);
      void gracefulShutdown(app);
    });
  });
};

const gracefulShutdown = async (app: Awaited<ReturnType<typeof buildApp>>): Promise<void> => {
  try {
    await app.close();
    await prisma.$disconnect();
    redis.disconnect();
    process.exit(0);
  } catch {
    process.exit(1);
  }
};

void start();
