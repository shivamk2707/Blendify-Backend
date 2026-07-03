// backend/src/utils/pagination.ts
// Cursor-based pagination utilities.
// Cursor = base64-encoded ID of the last item on the current page.
// All list endpoints use cursor pagination for consistent performance.

import type { PaginationMeta } from './response';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/**
 * Encode a record ID into a base64 cursor string.
 */
export const encodeCursor = (id: string): string =>
  Buffer.from(id, 'utf8').toString('base64url');

/**
 * Decode a base64 cursor string back to a record ID.
 * Returns null if the cursor is invalid.
 */
export const decodeCursor = (cursor: string): string | null => {
  try {
    return Buffer.from(cursor, 'base64url').toString('utf8');
  } catch {
    return null;
  }
};

/**
 * Parse pagination query params with sensible defaults.
 */
export const parsePaginationParams = (
  query: { cursor?: string; limit?: string | number },
): { cursor: string | null; limit: number } => {
  const limit = Math.min(
    Math.max(1, Number(query.limit ?? DEFAULT_PAGE_SIZE)),
    MAX_PAGE_SIZE,
  );
  const cursor = query.cursor ? decodeCursor(query.cursor) : null;
  return { cursor, limit };
};

/**
 * Build the pagination meta object for a paginated response.
 * Pass the array of items (already sliced to limit), and whether
 * there were more items available.
 *
 * @param items - The items for the current page
 * @param limit - Requested page size
 * @param getIdFn - Function to extract ID from an item (used to compute nextCursor)
 * @param total - Optional total count
 */
export const buildPaginationMeta = <T>(
  items: T[],
  limit: number,
  getIdFn: (item: T) => string,
  total?: number,
): PaginationMeta => {
  const hasMore = items.length === limit;
  const lastItem = items[items.length - 1];
  const nextCursor = hasMore && lastItem ? encodeCursor(getIdFn(lastItem)) : null;

  return {
    cursor: null, // the cursor that was used for this page (echo back if needed)
    nextCursor,
    hasMore,
    ...(total !== undefined ? { total } : {}),
  };
};

/**
 * Build Prisma cursor-pagination `where` clause.
 * Adds a `createdAt` descending cursor condition.
 *
 * @param cursor - Decoded ID (UUID) of the last seen item, or null for first page
 * @returns Prisma where clause additions
 */
export const buildCursorWhere = (
  cursor: string | null,
): { cursor?: { id: string }; skip?: number } => {
  if (!cursor) return {};
  return {
    cursor: { id: cursor },
    skip: 1, // skip the cursor item itself
  };
};
