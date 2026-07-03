// backend/src/types/index.ts
// Shared TypeScript types used across modules.

import type { User } from '@prisma/client';

// The authenticated user attached to every request after JWT verification.
// Subset of the Prisma User model — only what's needed for request context.
export type AuthUser = Pick<
  User,
  'id' | 'username' | 'displayName' | 'role' | 'isActive' | 'avatarKey'
>;

// Pagination query parameters
export interface PaginationQuery {
  cursor?: string;
  limit?: string;
}

// Standard list response shape before wrapping in successResponse
export interface PaginatedResult<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
  total?: number;
}

// Generic service return using Result pattern
export type ServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: import('../utils/errors').AppError };

// Utility: make all properties of T optional except the specified keys
export type RequiredPick<T, K extends keyof T> = Required<Pick<T, K>> & Partial<Omit<T, K>>;

// Utility: strip null/undefined from all properties
export type NonNullableProps<T> = { [K in keyof T]: NonNullable<T[K]> };
