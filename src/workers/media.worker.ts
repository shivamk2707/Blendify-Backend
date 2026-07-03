// backend/src/workers/media.worker.ts
// BullMQ worker — handles post-upload media processing.
// Images: compress/optimize via S3 copy (placeholder — extend with Sharp in prod).
// Videos: dispatch AWS MediaConvert transcode job.

import { Worker, type Job } from 'bullmq';
import { MediaConvertClient, CreateJobCommand } from '@aws-sdk/client-mediaconvert';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { QUEUE_NAMES, type MediaProcessingJobData } from '../config/bullmq';
import { cdnUrl } from '../utils/mediaUrl';

const getMediaConvertClient = (): MediaConvertClient =>
  new MediaConvertClient({
    region: env.AWS_REGION,
    endpoint: env.AWS_MEDIACONVERT_ENDPOINT,
    credentials: {
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    },
  });

export const startMediaWorker = (): Worker<MediaProcessingJobData> => {
  const worker = new Worker<MediaProcessingJobData>(
    QUEUE_NAMES.MEDIA_PROCESSING,
    async (job: Job<MediaProcessingJobData>) => {
      const { uploadId, s3Key, operation } = job.data;

      if (operation === 'transcode') {
        await handleVideoTranscode(uploadId, s3Key);
      } else {
        // Images: mark as READY immediately (S3 stores original; CDN serves it)
        // In production you'd run Sharp here for optimization
        const finalUrl = cdnUrl(s3Key);
        await prisma.mediaUpload.update({
          where: { id: uploadId },
          data: { status: 'READY', cdnUrl: finalUrl },
        });
      }
    },
    { connection: { url: process.env.REDIS_URL ?? 'redis://localhost:6379' }, concurrency: 5 },
  );

  worker.on('failed', (job, error) => {
    process.stderr.write(`Media worker: job ${job?.id ?? 'unknown'} failed — ${error.message}\n`);
    // Mark upload as failed so the client can surface an error
    if (job?.data.uploadId) {
      void prisma.mediaUpload.update({
        where: { id: job.data.uploadId },
        data: { status: 'FAILED' },
      });
    }
  });

  process.stdout.write('Media worker: started\n');
  return worker;
};

const handleVideoTranscode = async (uploadId: string, s3Key: string): Promise<void> => {
  if (!env.AWS_MEDIACONVERT_ENDPOINT || !env.AWS_MEDIACONVERT_ROLE_ARN) {
    // MediaConvert not configured — mark ready with original
    await prisma.mediaUpload.update({
      where: { id: uploadId },
      data: { status: 'READY', cdnUrl: cdnUrl(s3Key) },
    });
    return;
  }

  const client = getMediaConvertClient();
  const outputKey = s3Key.replace(/\.[^.]+$/, '_transcoded.mp4');
  const outputDir = `s3://${env.AWS_S3_BUCKET}/${outputKey.substring(0, outputKey.lastIndexOf('/') + 1)}`;

  const command = new CreateJobCommand({
    Role: env.AWS_MEDIACONVERT_ROLE_ARN,
    Settings: {
      Inputs: [
        {
          FileInput: `s3://${env.AWS_S3_BUCKET}/${s3Key}`,
          AudioSelectors: { 'Audio Selector 1': { DefaultSelection: 'DEFAULT' } },
          VideoSelector: {},
        },
      ],
      OutputGroups: [
        {
          OutputGroupSettings: {
            Type: 'FILE_GROUP_SETTINGS',
            FileGroupSettings: { Destination: outputDir },
          },
          Outputs: [
            {
              VideoDescription: {
                CodecSettings: {
                  Codec: 'H_264',
                  H264Settings: {
                    Bitrate: 2000000,
                    RateControlMode: 'CBR',
                    CodecProfile: 'HIGH',
                    CodecLevel: 'AUTO',
                  },
                },
              },
              AudioDescriptions: [
                {
                  CodecSettings: {
                    Codec: 'AAC',
                    AacSettings: { Bitrate: 128000, SampleRate: 44100 },
                  },
                },
              ],
              ContainerSettings: { Container: 'MP4' },
            },
          ],
        },
      ],
    },
    // Store the uploadId in UserMetadata so the MediaConvert SNS callback can find it
    UserMetadata: { uploadId },
  });

  await client.send(command);
  // Status remains PROCESSING until the MediaConvert SNS webhook calls back
  // (webhook endpoint not in Sprint B2 scope — added in B4)
};
