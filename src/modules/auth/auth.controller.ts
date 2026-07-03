// backend/src/modules/auth/auth.controller.ts
// Auth route handlers — parse request, call service, format response.
// No business logic here.

import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify';
import {
  SendOtpSchema,
  VerifyOtpSchema,
  RefreshTokenSchema,
  LogoutSchema,
  type SendOtpInput,
  type VerifyOtpInput,
  type RefreshTokenInput,
  type LogoutInput,
} from './auth.schema';
import * as AuthService from './auth.service';
import { successResponse } from '../../utils/response';
import { ValidationError, UnauthorizedError } from '../../utils/errors';

/**
 * POST /v1/auth/send-otp
 * Validates phone format. With Firebase phone auth, the actual OTP is sent
 * client-side by the Firebase SDK. This endpoint exists for:
 *   1. Validating the phone number format server-side
 *   2. Providing a hook for Twilio fallback SMS in future
 *   3. Rate-limiting OTP requests
 */
export const sendOtp = async (
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> => {
  const parsed = SendOtpSchema.safeParse(request.body);
  if (!parsed.success) {
    throw new ValidationError('Invalid phone number', { phone: parsed.error.flatten().fieldErrors });
  }

  // With Firebase client-side auth, OTP sending is handled by the Flutter SDK.
  // Server just acknowledges the request is valid.
  return reply.status(200).send(
    successResponse({
      message: 'OTP will be sent to the provided number via Firebase.',
    }),
  );
};

/**
 * POST /v1/auth/verify-otp
 * Accepts Firebase ID token (post-OTP verification on client),
 * verifies it server-side, creates/fetches user, returns JWT pair.
 */
export const verifyOtp = (fastify: FastifyInstance) =>
  async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const parsed = VerifyOtpSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new ValidationError('Invalid request body', parsed.error.flatten().fieldErrors as Record<string, unknown>);
    }

    const { idToken, phone } = parsed.data as VerifyOtpInput;

    const result = await AuthService.verifyOtpAndIssueTokens(fastify, idToken, phone);

    if (!result.ok) {
      throw result.error;
    }

    return reply.status(200).send(successResponse(result.data));
  };

/**
 * POST /v1/auth/refresh
 * Accepts an opaque refresh token, returns a new access + refresh token pair.
 */
export const refreshToken = (fastify: FastifyInstance) =>
  async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const parsed = RefreshTokenSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new ValidationError('Refresh token is required');
    }

    const { refreshToken: token } = parsed.data as RefreshTokenInput;

    const result = await AuthService.refreshAccessToken(fastify, token);

    if (!result.ok) {
      throw result.error;
    }

    return reply.status(200).send(successResponse(result.data));
  };

/**
 * POST /v1/auth/logout
 * Revokes the refresh token and blacklists the access token JTI.
 * Requires a valid access token (Authorization: Bearer ...).
 */
export const logout = async (
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> => {
  const parsed = LogoutSchema.safeParse(request.body);
  if (!parsed.success) {
    throw new ValidationError('Refresh token is required');
  }

  const { refreshToken: token } = parsed.data as LogoutInput;

  // jwtPayload is set by auth.middleware.ts
  if (!request.jwtPayload) {
    throw new UnauthorizedError();
  }

  const result = await AuthService.logout(
    request.jwtPayload.jti,
    request.jwtPayload.exp,
    token,
  );

  if (!result.ok) {
    throw result.error;
  }

  return reply.status(200).send(successResponse({ message: 'Logged out successfully' }));
};

/**
 * DELETE /v1/auth/account
 * Soft-deletes the authenticated user account (GDPR).
 */
export const deleteAccount = async (
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> => {
  const result = await AuthService.deleteAccount(request.user.id);

  if (!result.ok) {
    throw result.error;
  }

  return reply.status(204).send();
};
