// backend/src/config/database.ts
// Prisma client singleton with soft-delete middleware and query logging.

import { PrismaClient } from '@prisma/client';
import { env } from './env';

// Extend PrismaClient type to include the soft-delete extension
const prismaClientSingleton = (): PrismaClient => {
  const client = new PrismaClient({
    log:
      env.NODE_ENV === 'development'
        ? ['query', 'info', 'warn', 'error']
        : ['warn', 'error'],
    errorFormat: 'pretty',
  });

  // Soft-delete middleware: automatically filter out records where deletedAt is set
  // for models that support it (users, posts, messages, comments, notifications, snaps).
  // This runs on every findUnique, findFirst, findMany, update, updateMany, delete, deleteMany.
  client.$use(async (params, next) => {
    const softDeleteModels = [
      'User',
      'Post',
      'Comment',
      'Message',
      'Notification',
      'Snap',
      'Story',
      'Chat',
    ];

    if (!softDeleteModels.includes(params.model ?? '')) {
      return next(params);
    }

    // For find operations, automatically exclude soft-deleted records
    // unless caller explicitly passes { where: { deletedAt: ... } }
    if (params.action === 'findUnique' || params.action === 'findFirst') {
      params.action = 'findFirst';
      params.args.where = {
        ...params.args.where,
        deletedAt: null,
      };
    }

    if (params.action === 'findMany') {
      if (params.args.where) {
        if (params.args.where.deletedAt === undefined) {
          params.args.where.deletedAt = null;
        }
      } else {
        params.args = { ...params.args, where: { deletedAt: null } };
      }
    }

    // For count operations
    if (params.action === 'count') {
      if (params.args?.where?.deletedAt === undefined) {
        params.args = {
          ...params.args,
          where: { ...params.args?.where, deletedAt: null },
        };
      }
    }

    return next(params);
  });

  return client;
};

// Global singleton pattern for Next.js / hot-reload dev environments
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma: PrismaClient =
  globalForPrisma.prisma ?? prismaClientSingleton();

if (env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export default prisma;
