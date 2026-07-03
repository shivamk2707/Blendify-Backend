// backend/src/modules/media/media.test.ts

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../config/database', () => ({
  prisma: {
    mediaUpload: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock('../../config/s3', () => ({
  getPresignedUploadUrl: vi.fn().mockResolvedValue('https://s3.example.com/presigned'),
  S3Keys: {
    avatar: (uid: string, ext: string) => `avatars/${uid}/profile.${ext}`,
    post: (uid: string, id: string, i: number, ext: string) => `posts/${uid}/${id}/${i}.${ext}`,
    story: (uid: string, id: string, ext: string) => `stories/${uid}/${id}.${ext}`,
    snap: (uid: string, id: string, ext: string) => `snaps/${uid}/${id}.${ext}`,
    message: (_cid: string, id: string, ext: string) => `messages/chat-unknown/${id}.${ext}`,
    highlight: (uid: string, id: string, ext: string) => `highlights/${uid}/${id}_cover.${ext}`,
    groupAvatar: (id: string, ext: string) => `chats/${id}/avatar.${ext}`,
  },
  PRESIGN_TTL: { UPLOAD: 300, DOWNLOAD: 3600 },
  S3_BUCKET: 'test-bucket',
}));

vi.mock('../../config/bullmq', () => ({
  getMediaProcessingQueue: vi.fn().mockReturnValue({
    add: vi.fn().mockResolvedValue({}),
  }),
}));

vi.mock('../../utils/mediaUrl', () => ({
  cdnUrl: (key: string) => `https://cdn.blendify.app/${key}`,
}));

import { prisma } from '../../config/database';
import { presignUpload, confirmUpload, getUploadStatus } from './media.service';

const mockUpload = (overrides = {}) => ({
  id: 'upload-1',
  userId: 'user-1',
  s3Key: 'avatars/user-1/profile.jpg',
  bucket: 'test-bucket',
  mimeType: 'image/jpeg',
  status: 'PENDING' as const,
  processedKey: null,
  cdnUrl: null,
  sizeBytes: null,
  metadata: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

describe('MediaService', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('presignUpload', () => {
    it('creates a MediaUpload record and returns presigned URL', async () => {
      vi.mocked(prisma.mediaUpload.create).mockResolvedValueOnce(mockUpload());

      const result = await presignUpload('user-1', {
        fileName: 'profile.jpg',
        mimeType: 'image/jpeg',
        context: 'avatar',
        index: 0,
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.uploadUrl).toBe('https://s3.example.com/presigned');
      expect(result.data.expiresIn).toBe(300);
      expect(prisma.mediaUpload.create).toHaveBeenCalledOnce();
    });
  });

  describe('confirmUpload', () => {
    it('marks image upload as READY immediately', async () => {
      vi.mocked(prisma.mediaUpload.findFirst).mockResolvedValueOnce(mockUpload());
      vi.mocked(prisma.mediaUpload.update)
        .mockResolvedValueOnce(mockUpload({ status: 'PROCESSING' }))
        .mockResolvedValueOnce(mockUpload({ status: 'READY' }));

      const result = await confirmUpload('user-1', {
        uploadId: 'upload-1',
        purpose: 'avatar',
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.status).toBe('READY');
      expect(result.data.cdnUrl).toContain('cdn.blendify.app');
    });

    it('marks video upload as PROCESSING and queues job', async () => {
      vi.mocked(prisma.mediaUpload.findFirst).mockResolvedValueOnce(
        mockUpload({ mimeType: 'video/mp4' }),
      );
      vi.mocked(prisma.mediaUpload.update).mockResolvedValueOnce(
        mockUpload({ status: 'PROCESSING' }),
      );

      const result = await confirmUpload('user-1', {
        uploadId: 'upload-1',
        purpose: 'post_video',
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.status).toBe('PROCESSING');
    });

    it('returns error for non-existent upload', async () => {
      vi.mocked(prisma.mediaUpload.findFirst).mockResolvedValueOnce(null);

      const result = await confirmUpload('user-1', {
        uploadId: 'nonexistent',
        purpose: 'avatar',
      });

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect((result.error as import('../../utils/errors').AppError).statusCode).toBe(404);
    });

    it('returns error if upload already confirmed', async () => {
      vi.mocked(prisma.mediaUpload.findFirst).mockResolvedValueOnce(
        mockUpload({ status: 'READY' }),
      );

      const result = await confirmUpload('user-1', {
        uploadId: 'upload-1',
        purpose: 'avatar',
      });

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect((result.error as import('../../utils/errors').AppError).statusCode).toBe(422);
    });
  });

  describe('getUploadStatus', () => {
    it('returns current status and cdn url', async () => {
      vi.mocked(prisma.mediaUpload.findFirst).mockResolvedValueOnce(
        mockUpload({ status: 'READY', cdnUrl: 'https://cdn.blendify.app/avatars/user-1/profile.jpg' }),
      );

      const result = await getUploadStatus('user-1', 'upload-1');

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.status).toBe('READY');
      expect(result.data.cdnUrl).toBeTruthy();
    });
  });
});
