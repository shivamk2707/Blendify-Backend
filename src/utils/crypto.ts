// backend/src/utils/crypto.ts
// Cryptographic utilities:
//   - Phone number hashing (SHA-256 + pepper) for contact matching
//   - Secure random token generation for refresh tokens
//   - UUID generation

import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env';

/**
 * Hash a phone number using SHA-256 with a server-side pepper.
 * Used for contact matching without storing raw phone numbers in search indices.
 * The original phone is still stored (encrypted at rest by DB), but the hash
 * allows contact discovery without exposing phone numbers.
 */
export const hashPhone = (phone: string): string => {
  return crypto
    .createHash('sha256')
    .update(phone + env.PHONE_HASH_PEPPER)
    .digest('hex');
};

/**
 * Generate a cryptographically secure random token.
 * Used for opaque refresh tokens stored in Redis.
 * @param bytes - Number of random bytes (default 48 = 96 hex chars)
 */
export const generateSecureToken = (bytes = 48): string => {
  return crypto.randomBytes(bytes).toString('hex');
};

/**
 * Generate a UUID v4.
 */
export const generateId = (): string => uuidv4();

/**
 * Constant-time string comparison to prevent timing attacks.
 * Use when comparing tokens or secrets.
 */
export const safeCompare = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
};

/**
 * Hash a value with SHA-256 (general purpose, not phone-specific).
 */
export const sha256 = (value: string): string =>
  crypto.createHash('sha256').update(value).digest('hex');
