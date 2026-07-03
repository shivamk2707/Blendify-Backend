// backend/src/config/bullmq.ts
// BullMQ queue definitions — all queues backed by the same Redis instance.
// Workers are defined separately in src/workers/.

import { Queue, type QueueOptions } from 'bullmq';

// Shared queue options — pass the Redis URL string so BullMQ uses its own
// bundled ioredis internally, avoiding version mismatch type errors.
const defaultQueueOptions: QueueOptions = {
  connection: { url: process.env.REDIS_URL ?? 'redis://localhost:6379' },
  defaultJobOptions: {
    removeOnComplete: { count: 100 }, // keep last 100 completed jobs for debugging
    removeOnFail: { count: 500 },     // keep last 500 failed jobs for alerting
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 2000, // 2s, 4s, 8s
    },
  },
};

// Queue name constants — single source of truth
export const QUEUE_NAMES = {
  NOTIFICATION: 'notification',
  MEDIA_PROCESSING: 'media-processing',
  STORY_EXPIRY: 'story-expiry',
  SNAP_EXPIRY: 'snap-expiry',
  SEARCH_INDEX: 'search-index',
  FEED_CACHE: 'feed-cache',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

// Job data type definitions

export interface NotificationJobData {
  userId: string;          // recipient
  type: string;            // NotificationType
  actorId?: string;
  entityId?: string;
  entityType?: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface MediaProcessingJobData {
  uploadId: string;        // MediaUpload.id
  userId: string;
  s3Key: string;
  mimeType: string;
  operation: 'transcode' | 'thumbnail' | 'compress';
}

export interface StoryExpiryJobData {
  storyId: string;
  mediaKey: string;
  authorId: string;
}

export interface SnapExpiryJobData {
  snapId: string;
  mediaKey: string;
  senderId: string;
}

export interface SearchIndexJobData {
  action: 'index' | 'update' | 'delete';
  entity: 'user' | 'post' | 'hashtag';
  entityId: string;
}

export interface FeedCacheJobData {
  userId: string;          // whose feed to regenerate
  reason: 'new_post' | 'follow' | 'unfollow' | 'delete_post';
  actorId?: string;        // who triggered the regeneration
}

// Queue instances — lazy initialization
let _notificationQueue: Queue<NotificationJobData> | null = null;
let _mediaProcessingQueue: Queue<MediaProcessingJobData> | null = null;
let _storyExpiryQueue: Queue<StoryExpiryJobData> | null = null;
let _snapExpiryQueue: Queue<SnapExpiryJobData> | null = null;
let _searchIndexQueue: Queue<SearchIndexJobData> | null = null;
let _feedCacheQueue: Queue<FeedCacheJobData> | null = null;

export const getNotificationQueue = (): Queue<NotificationJobData> => {
  if (!_notificationQueue) {
    _notificationQueue = new Queue<NotificationJobData>(
      QUEUE_NAMES.NOTIFICATION,
      defaultQueueOptions,
    );
  }
  return _notificationQueue;
};

export const getMediaProcessingQueue = (): Queue<MediaProcessingJobData> => {
  if (!_mediaProcessingQueue) {
    _mediaProcessingQueue = new Queue<MediaProcessingJobData>(
      QUEUE_NAMES.MEDIA_PROCESSING,
      defaultQueueOptions,
    );
  }
  return _mediaProcessingQueue;
};

export const getStoryExpiryQueue = (): Queue<StoryExpiryJobData> => {
  if (!_storyExpiryQueue) {
    _storyExpiryQueue = new Queue<StoryExpiryJobData>(
      QUEUE_NAMES.STORY_EXPIRY,
      { ...defaultQueueOptions },
    );
  }
  return _storyExpiryQueue;
};

export const getSnapExpiryQueue = (): Queue<SnapExpiryJobData> => {
  if (!_snapExpiryQueue) {
    _snapExpiryQueue = new Queue<SnapExpiryJobData>(
      QUEUE_NAMES.SNAP_EXPIRY,
      defaultQueueOptions,
    );
  }
  return _snapExpiryQueue;
};

export const getSearchIndexQueue = (): Queue<SearchIndexJobData> => {
  if (!_searchIndexQueue) {
    _searchIndexQueue = new Queue<SearchIndexJobData>(
      QUEUE_NAMES.SEARCH_INDEX,
      defaultQueueOptions,
    );
  }
  return _searchIndexQueue;
};

export const getFeedCacheQueue = (): Queue<FeedCacheJobData> => {
  if (!_feedCacheQueue) {
    _feedCacheQueue = new Queue<FeedCacheJobData>(
      QUEUE_NAMES.FEED_CACHE,
      defaultQueueOptions,
    );
  }
  return _feedCacheQueue;
};
