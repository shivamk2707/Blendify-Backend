// backend/src/types/fastify.d.ts
// Augment Fastify's type definitions to add req.user and other custom decorations.

import 'fastify';
import type { AuthUser } from './index';

declare module 'fastify' {
  interface FastifyRequest {
    /**
     * The authenticated user, populated by auth.middleware.ts preHandler.
     * Only available on protected routes — will be undefined on public routes.
     */
    user: AuthUser;

    /**
     * The raw JWT payload, available after token verification.
     */
    jwtPayload?: {
      sub: string;   // userId
      jti: string;   // JWT ID (for blacklisting)
      iat: number;
      exp: number;
    };
  }

  interface FastifyInstance {
    /**
     * Authenticate a request — verifies the Bearer JWT and populates req.user.
     * Use as a preHandler hook on protected routes.
     */
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}
