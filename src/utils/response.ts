// backend/src/utils/response.ts
// Standard API response envelope helpers.
// Every controller uses these to ensure consistent shape.

export interface PaginationMeta {
  cursor: string | null;
  nextCursor: string | null;
  hasMore: boolean;
  total?: number;
}

export interface SuccessResponse<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

export interface ErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

export type ApiResponse<T> = SuccessResponse<T> | ErrorResponse;

/**
 * Wrap data in a success envelope.
 */
export const successResponse = <T>(
  data: T,
  meta?: PaginationMeta,
): SuccessResponse<T> => ({
  success: true,
  data,
  ...(meta ? { meta } : {}),
});

/**
 * Wrap error info in an error envelope.
 */
export const errorResponse = (
  code: string,
  message: string,
  details?: Record<string, unknown>,
): ErrorResponse => ({
  success: false,
  error: {
    code,
    message,
    ...(details ? { details } : {}),
  },
});

/**
 * Result type — used as return type for all service functions.
 * Controllers unwrap this and call successResponse / errorResponse.
 */
export type Result<T, E = Error> =
  | { ok: true; data: T }
  | { ok: false; error: E };

export const ok = <T>(data: T): Result<T, never> => ({ ok: true, data });

export const err = <E extends Error>(error: E): Result<never, E> => ({
  ok: false,
  error,
});
