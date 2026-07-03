// backend/src/utils/errors.ts
// Typed AppError classes. All errors thrown in services extend AppError.
// The global error handler in middleware/errorHandler.ts catches these
// and formats them into the standard API response envelope.

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'BUSINESS_LOGIC_ERROR'
  | 'RATE_LIMITED'
  | 'INTERNAL_SERVER_ERROR'
  | 'SERVICE_UNAVAILABLE'
  | 'FIREBASE_ERROR'
  | 'OTP_INVALID'
  | 'OTP_EXPIRED'
  | 'TOKEN_EXPIRED'
  | 'TOKEN_INVALID'
  | 'ACCOUNT_DELETED'
  | 'ACCOUNT_SUSPENDED'
  | 'BLOCKED_USER'
  | 'PRIVATE_ACCOUNT'
  | 'ALREADY_FOLLOWING'
  | 'NOT_FOLLOWING'
  | 'FOLLOW_REQUEST_PENDING'
  | 'UPLOAD_FAILED'
  | 'MEDIA_PROCESSING_FAILED';

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown>;
  public readonly isOperational: boolean;

  constructor(
    message: string,
    code: ErrorCode,
    statusCode: number,
    details?: Record<string, unknown>,
    isOperational = true,
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = isOperational;

    // Capture stack trace, excluding constructor call from it
    Error.captureStackTrace(this, this.constructor);
  }
}

// 400
export class ValidationError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'VALIDATION_ERROR', 400, details);
  }
}

// 401
export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required', code: ErrorCode = 'UNAUTHORIZED') {
    super(message, code, 401);
  }
}

export class TokenExpiredError extends UnauthorizedError {
  constructor() {
    super('Token has expired', 'TOKEN_EXPIRED');
  }
}

export class TokenInvalidError extends UnauthorizedError {
  constructor() {
    super('Token is invalid', 'TOKEN_INVALID');
  }
}

export class OtpInvalidError extends AppError {
  constructor() {
    super('OTP code is invalid', 'OTP_INVALID', 401);
  }
}

export class OtpExpiredError extends AppError {
  constructor() {
    super('OTP code has expired', 'OTP_EXPIRED', 401);
  }
}

// 403
export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to perform this action') {
    super(message, 'FORBIDDEN', 403);
  }
}

export class BlockedUserError extends AppError {
  constructor() {
    super('Action not allowed', 'BLOCKED_USER', 403);
  }
}

export class PrivateAccountError extends AppError {
  constructor() {
    super('This account is private', 'PRIVATE_ACCOUNT', 403);
  }
}

// 404
export class NotFoundError extends AppError {
  constructor(resource = 'Resource') {
    super(`${resource} not found`, 'NOT_FOUND', 404);
  }
}

// 409
export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 'CONFLICT', 409);
  }
}

export class AlreadyFollowingError extends ConflictError {
  constructor() {
    super('You are already following this user');
  }
}

export class FollowRequestPendingError extends ConflictError {
  constructor() {
    super('A follow request is already pending');
  }
}

// 422
export class BusinessLogicError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'BUSINESS_LOGIC_ERROR', 422, details);
  }
}

// 429
export class RateLimitError extends AppError {
  constructor(message = 'Too many requests, please try again later') {
    super(message, 'RATE_LIMITED', 429);
  }
}

// 500
export class InternalError extends AppError {
  constructor(message = 'An internal server error occurred') {
    super(message, 'INTERNAL_SERVER_ERROR', 500, undefined, false);
  }
}

// Type guard
export const isAppError = (error: unknown): error is AppError =>
  error instanceof AppError;
