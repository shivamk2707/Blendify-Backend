// backend/src/utils/mediaUrl.ts
// CloudFront URL builder.
// All public media (posts, stories, avatars) is served via CloudFront.
// Private media (snaps, DM attachments) uses presigned S3 URLs.

import { env } from '../config/env';

const CDN_BASE = `https://${env.AWS_CLOUDFRONT_DOMAIN}`;

/**
 * Build a CloudFront URL for a given S3 key.
 * Use for public content: avatars, post media, story media, thumbnails.
 */
export const cdnUrl = (s3Key: string): string => {
  // Ensure no double slashes
  const key = s3Key.startsWith('/') ? s3Key.slice(1) : s3Key;
  return `${CDN_BASE}/${key}`;
};

/**
 * Build CDN URL only if the key is non-null/non-empty.
 * Returns null for unset optional media fields.
 */
export const cdnUrlOrNull = (s3Key: string | null | undefined): string | null => {
  if (!s3Key) return null;
  return cdnUrl(s3Key);
};

/**
 * Extract the S3 key from a CloudFront URL.
 * Used when we need to delete/process the underlying S3 object.
 */
export const extractS3Key = (cdnUrlString: string): string => {
  return cdnUrlString.replace(`${CDN_BASE}/`, '');
};
