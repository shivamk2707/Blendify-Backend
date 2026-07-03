// backend/tests/helpers/testDb.ts
// Test database helpers — truncate tables between tests, create fixtures.
// Only used in integration tests that run against a real test DB.

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL } },
});

/**
 * Truncate all tables in the correct order (respecting FK constraints).
 * Call in beforeEach for integration tests.
 */
export const truncateAll = async (): Promise<void> => {
  const tables = [
    'message_reads',
    'messages',
    'chat_members',
    'chats',
    'snap_streaks',
    'snaps',
    'highlight_stories',
    'highlights',
    'story_views',
    'stories',
    'post_hashtags',
    'hashtags',
    'comment_likes',
    'comments',
    'post_saves',
    'post_likes',
    'posts',
    'notifications',
    'media_uploads',
    'calls',
    'device_tokens',
    'refresh_tokens',
    'close_friends',
    'blocks',
    'follows',
    'users',
  ];

  for (const table of tables) {
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE "${table}" CASCADE`);
  }
};

/**
 * Create a test user with sensible defaults.
 */
export const createTestUser = async (
  overrides: {
    phone?: string;
    username?: string;
    displayName?: string;
    isPrivate?: boolean;
  } = {},
) => {
  const suffix = Math.floor(Math.random() * 100000);
  return prisma.user.create({
    data: {
      phone: overrides.phone ?? `+1555${String(suffix).padStart(7, '0')}`,
      phoneHash: `testhash_${suffix}`,
      username: overrides.username ?? `testuser_${suffix}`,
      displayName: overrides.displayName ?? `Test User ${suffix}`,
      isPrivate: overrides.isPrivate ?? false,
    },
  });
};

export { prisma as testPrisma };
