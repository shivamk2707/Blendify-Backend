// backend/src/modules/auth/auth.schema.ts
// Zod schemas for all auth request/response shapes.
// These are the single source of truth — used in controllers for validation
// and registered as Fastify JSON schemas for Swagger docs.

import { z } from 'zod';

// ── Request schemas ──────────────────────────────────────────────────────────

export const SendOtpSchema = z.object({
  phone: z
    .string()
    .min(7)
    .max(16)
    .regex(/^\+[1-9]\d{6,14}$/, 'Phone must be in E.164 format (e.g. +15550001111)'),
});

export const VerifyOtpSchema = z.object({
  // Firebase phone auth flow:
  // Flutter client signs in via firebase_auth SDK → gets an ID token.
  // We verify that ID token server-side via Firebase Admin SDK.
  // The idToken IS the proof of OTP verification — no separate OTP field needed.
  idToken: z.string().min(1, 'Firebase ID token is required'),
  phone: z
    .string()
    .min(7)
    .max(16)
    .regex(/^\+[1-9]\d{6,14}$/, 'Phone must be in E.164 format'),
});

export const RefreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

export const LogoutSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

// ── Response schemas ─────────────────────────────────────────────────────────

export const TokenPairSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresIn: z.number(), // seconds
});

export const AuthUserSchema = z.object({
  id: z.string().uuid(),
  phone: z.string(),
  username: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
  isProfileComplete: z.boolean(),
  role: z.string(),
});

export const VerifyOtpResponseSchema = z.object({
  tokens: TokenPairSchema,
  user: AuthUserSchema,
  isNewUser: z.boolean(),
});

// ── Inferred TypeScript types ─────────────────────────────────────────────────

export type SendOtpInput = z.infer<typeof SendOtpSchema>;
export type VerifyOtpInput = z.infer<typeof VerifyOtpSchema>;
export type RefreshTokenInput = z.infer<typeof RefreshTokenSchema>;
export type LogoutInput = z.infer<typeof LogoutSchema>;
export type TokenPair = z.infer<typeof TokenPairSchema>;
export type AuthUserOutput = z.infer<typeof AuthUserSchema>;
export type VerifyOtpResponse = z.infer<typeof VerifyOtpResponseSchema>;

// ── Fastify JSON schema (for route registration + Swagger) ────────────────────

export const sendOtpJsonSchema = {
  tags: ['auth'],
  summary: 'Request OTP via Firebase phone auth',
  body: {
    type: 'object',
    required: ['phone'],
    properties: {
      phone: {
        type: 'string',
        description: 'Phone number in E.164 format',
      },
    },
  },
  response: {
    200: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: {
          type: 'object',
          properties: {
            message: { type: 'string' },
          },
        },
      },
    },
  },
};

export const verifyOtpJsonSchema = {
  tags: ['auth'],
  summary: 'Verify Firebase ID token and issue JWT pair',
  body: {
    type: 'object',
    required: ['idToken', 'phone'],
    properties: {
      idToken: {
        type: 'string',
        description: 'Firebase ID token from client-side firebase_auth SDK',
      },
      phone: {
        type: 'string',
        description: 'Phone number in E.164 format',
      },
    },
  },
  response: {
    200: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: {
          type: 'object',
          properties: {
            tokens: {
              type: 'object',
              properties: {
                accessToken: { type: 'string' },
                refreshToken: { type: 'string' },
                expiresIn: { type: 'number' },
              },
            },
            user: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                phone: { type: 'string' },
                username: { type: 'string' },
                displayName: { type: 'string' },
                avatarUrl: { type: 'string', nullable: true },
                isProfileComplete: { type: 'boolean' },
                role: { type: 'string' },
              },
            },
            isNewUser: { type: 'boolean' },
          },
        },
      },
    },
  },
};

export const refreshTokenJsonSchema = {
  tags: ['auth'],
  summary: 'Refresh access token',
  body: {
    type: 'object',
    required: ['refreshToken'],
    properties: {
      refreshToken: { type: 'string' },
    },
  },
};

export const logoutJsonSchema = {
  tags: ['auth'],
  summary: 'Logout and invalidate refresh token',
  security: [{ bearerAuth: [] }],
  body: {
    type: 'object',
    required: ['refreshToken'],
    properties: {
      refreshToken: { type: 'string' },
    },
  },
};

export const deleteAccountJsonSchema = {
  tags: ['auth'],
  summary: 'Permanently delete account (GDPR)',
  security: [{ bearerAuth: [] }],
};
