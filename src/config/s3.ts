// backend/src/config/s3.ts
// AWS S3 client and presigned URL helpers.
// All media is stored in S3 and served via CloudFront.

import { S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { PutObjectCommand, DeleteObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { env } from './env';

export const s3Client = new S3Client({
  region: env.AWS_REGION,
  credentials: {
    accessKeyId: env.AWS_ACCESS_KEY_ID,
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
  },
});

export const S3_BUCKET = env.AWS_S3_BUCKET;

// Presigned URL TTLs (seconds)
export const PRESIGN_TTL = {
  UPLOAD: 300,    // 5 minutes to complete upload
  DOWNLOAD: 3600, // 1 hour for private content
} as const;

/**
 * Generate a presigned PUT URL allowing a client to upload directly to S3.
 * After upload, client calls POST /v1/media/confirm to trigger processing.
 */
export const getPresignedUploadUrl = async (
  key: string,
  contentType: string,
  expiresIn: number = PRESIGN_TTL.UPLOAD,
): Promise<string> => {
  const command = new PutObjectCommand({
    Bucket: S3_BUCKET,
    Key: key,
    ContentType: contentType,
  });
  return getSignedUrl(s3Client, command, { expiresIn });
};

/**
 * Generate a presigned GET URL for private content (snaps, DM media).
 * Public content should use CloudFront URLs instead.
 */
export const getPresignedDownloadUrl = async (
  key: string,
  expiresIn: number = PRESIGN_TTL.DOWNLOAD,
): Promise<string> => {
  const command = new GetObjectCommand({
    Bucket: S3_BUCKET,
    Key: key,
  });
  return getSignedUrl(s3Client, command, { expiresIn });
};

/**
 * Delete an object from S3.
 * Called by snap-expiry and story-expiry workers.
 */
export const deleteS3Object = async (key: string): Promise<void> => {
  const command = new DeleteObjectCommand({
    Bucket: S3_BUCKET,
    Key: key,
  });
  await s3Client.send(command);
};

/**
 * S3 key naming conventions for consistent organization.
 * All keys are organized by feature area and userId.
 */
export const S3Keys = {
  avatar: (userId: string, ext: string) => `avatars/${userId}/profile.${ext}`,
  post: (userId: string, postId: string, index: number, ext: string) =>
    `posts/${userId}/${postId}/${index}.${ext}`,
  story: (userId: string, storyId: string, ext: string) =>
    `stories/${userId}/${storyId}.${ext}`,
  snap: (senderId: string, snapId: string, ext: string) =>
    `snaps/${senderId}/${snapId}.${ext}`,
  message: (chatId: string, messageId: string, ext: string) =>
    `messages/${chatId}/${messageId}.${ext}`,
  highlight: (userId: string, highlightId: string, ext: string) =>
    `highlights/${userId}/${highlightId}_cover.${ext}`,
  groupAvatar: (chatId: string, ext: string) =>
    `chats/${chatId}/avatar.${ext}`,
} as const;

export default s3Client;
