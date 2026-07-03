// backend/src/modules/media/media.service.ts
// Media upload management — presign S3 URLs, confirm uploads, trigger processing.

import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../../config/database';
import { getPresignedUploadUrl, S3Keys, PRESIGN_TTL, S3_BUCKET } from '../../config/s3';
import { cdnUrl } from '../../utils/mediaUrl';
import { getMediaProcessingQueue } from '../../config/bullmq';
import { NotFoundError, BusinessLogicError } from '../../utils/errors';
import { ok, err, type Result } from '../../utils/response';
import type { PresignUploadInput, ConfirmUploadInput } from './media.schema';

// ── Helpers ───────────────────────────────────────────────────────────────────

const extFromMime = (mimeType: string): string => {
  const map: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'video/mp4': 'mp4',
    'video/quicktime': 'mov',
    'video/webm': 'webm',
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'audio/aac': 'aac',
  };
  return map[mimeType] ?? 'bin';
};

const buildS3Key = (
  userId: string,
  context: PresignUploadInput['context'],
  mimeType: string,
  index: number,
): string => {
  const id = uuidv4();
  const ext = extFromMime(mimeType);

  switch (context) {
    case 'avatar':         return S3Keys.avatar(userId, ext);
    case 'post':           return S3Keys.post(userId, id, index, ext);
    case 'story':          return S3Keys.story(userId, id, ext);
    case 'snap':           return S3Keys.snap(userId, id, ext);
    case 'message':        return S3Keys.message('chat-unknown', id, ext);
    case 'highlight':      return S3Keys.highlight(userId, id, ext);
    case 'group_avatar':   return S3Keys.groupAvatar(id, ext);
    default:               return `uploads/${userId}/${id}.${ext}`;
  }
};

// ── Service ───────────────────────────────────────────────────────────────────

export interface PresignResult {
  uploadId: string;
  uploadUrl: string;
  s3Key: string;
  expiresIn: number;
}

/**
 * Generate a presigned PUT URL.
 * Records a MediaUpload row in PENDING status.
 */
export const presignUpload = async (
  userId: string,
  input: PresignUploadInput,
): Promise<Result<PresignResult>> => {
  const s3Key = buildS3Key(userId, input.context, input.mimeType, input.index);

  // Record the pending upload so we can track it
  const upload = await prisma.mediaUpload.create({
    data: {
      userId,
      s3Key,
      bucket: S3_BUCKET,
      mimeType: input.mimeType,
      status: 'PENDING',
    },
  });

  const uploadUrl = await getPresignedUploadUrl(s3Key, input.mimeType, PRESIGN_TTL.UPLOAD);

  return ok({
    uploadId: upload.id,
    uploadUrl,
    s3Key,
    expiresIn: PRESIGN_TTL.UPLOAD,
  });
};

/**
 * Confirm an upload is complete and trigger async processing.
 * Client calls this after the PUT to S3 succeeds.
 */
export const confirmUpload = async (
  userId: string,
  input: ConfirmUploadInput,
): Promise<Result<{ cdnUrl: string; status: string }>> => {
  const upload = await prisma.mediaUpload.findFirst({
    where: { id: input.uploadId, userId },
  });

  if (!upload) {
    return err(new NotFoundError('Upload record'));
  }

  if (upload.status !== 'PENDING') {
    return err(new BusinessLogicError('Upload has already been confirmed'));
  }

  const isVideo =
    upload.mimeType.startsWith('video/') ||
    input.purpose === 'reel' ||
    input.purpose === 'post_video';

  // Mark as processing
  await prisma.mediaUpload.update({
    where: { id: upload.id },
    data: { status: 'PROCESSING' },
  });

  // Queue background processing job
  const mediaQueue = getMediaProcessingQueue();
  await mediaQueue.add(
    isVideo ? 'transcode' : 'compress',
    {
      uploadId: upload.id,
      userId,
      s3Key: upload.s3Key,
      mimeType: upload.mimeType,
      operation: isVideo ? 'transcode' : 'compress',
    },
    {
      // Images process fast — bump priority
      priority: isVideo ? 10 : 5,
    },
  );

  // For images, we can return the CDN URL immediately (no transcode needed)
  // For video, the URL will be available after the worker completes
  const immediateUrl = isVideo ? null : cdnUrl(upload.s3Key);

  if (!isVideo && immediateUrl) {
    await prisma.mediaUpload.update({
      where: { id: upload.id },
      data: { status: 'READY', cdnUrl: immediateUrl },
    });
  }

  return ok({
    cdnUrl: immediateUrl ?? `Processing — check back shortly`,
    status: isVideo ? 'PROCESSING' : 'READY',
  });
};

/**
 * Get upload status — used by client to poll until READY.
 */
export const getUploadStatus = async (
  userId: string,
  uploadId: string,
): Promise<Result<{ status: string; cdnUrl: string | null }>> => {
  const upload = await prisma.mediaUpload.findFirst({
    where: { id: uploadId, userId },
  });
  if (!upload) return err(new NotFoundError('Upload'));

  return ok({
    status: upload.status,
    cdnUrl: upload.cdnUrl ?? null,
  });
};
