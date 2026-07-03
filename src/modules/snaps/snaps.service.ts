// backend/src/modules/snaps/snaps.service.ts
// Snaps business logic — create, open, screenshot, streaks.

import { prisma } from '../../config/database';
import { cdnUrl, cdnUrlOrNull } from '../../utils/mediaUrl';
import { getPresignedDownloadUrl } from '../../config/s3';
import { getSnapExpiryQueue } from '../../config/bullmq';
import { redis, RedisKeys } from '../../config/redis';
import { getIo } from '../../websocket/socket';
import { emitNewSnap, emitSnapScreenshot } from '../../websocket/handlers/snap.handler';
import {
  NotFoundError,
  ForbiddenError,
  BusinessLogicError,
} from '../../utils/errors';
import { ok, err, type Result } from '../../utils/response';
import type { CreateSnapInput, SnapDto } from './snaps.schema';
import type { Snap, User } from '@prisma/client';

// ── Constants ─────────────────────────────────────────────────────────────────

// Unopened snaps expire after 24h; opened snaps expire after view duration
const UNOPENED_TTL_HOURS = 24;
// Streak window: both users must snap within 24h of each other to maintain streak
const STREAK_WINDOW_HOURS = 24;

// ── DTO mapper ────────────────────────────────────────────────────────────────

const toSnapDto = (snap: Snap & { sender: User }, mediaUrl?: string): SnapDto => ({
  id: snap.id,
  senderId: snap.senderId,
  senderUsername: snap.sender.username,
  senderAvatarUrl: cdnUrlOrNull(snap.sender.avatarKey),
  mediaType: snap.mediaType,
  status: snap.status,
  duration: snap.duration,
  openedAt: snap.openedAt?.toISOString() ?? null,
  expiresAt: snap.expiresAt.toISOString(),
  createdAt: snap.createdAt.toISOString(),
  ...(mediaUrl ? { mediaUrl } : {}),
});

// ── Service: create snap ──────────────────────────────────────────────────────

export const createSnap = async (
  senderId: string,
  input: CreateSnapInput,
): Promise<Result<SnapDto>> => {
  const recipient = await prisma.user.findFirst({ where: { id: input.recipientId } });
  if (!recipient) return err(new NotFoundError('Recipient'));

  // Check not blocked
  const block = await prisma.block.findFirst({
    where: {
      OR: [
        { blockerId: senderId, blockedId: input.recipientId },
        { blockerId: input.recipientId, blockedId: senderId },
      ],
    },
  });
  if (block) return err(new ForbiddenError('Cannot send snap to this user'));

  const expiresAt = new Date(Date.now() + UNOPENED_TTL_HOURS * 60 * 60 * 1000);

  const snap = await prisma.snap.create({
    data: {
      senderId,
      recipientId: input.recipientId,
      mediaKey: input.mediaKey,
      mediaType: input.mediaType,
      duration: input.duration,
      chatId: input.chatId ?? null,
      status: 'SENT',
      expiresAt,
    },
    include: { sender: true },
  });

  // Schedule expiry job for S3 cleanup
  const expiryQueue = getSnapExpiryQueue();
  await expiryQueue.add(
    'expire-snap',
    { snapId: snap.id, mediaKey: snap.mediaKey, senderId },
    { delay: UNOPENED_TTL_HOURS * 60 * 60 * 1000 },
  );

  // Emit real-time snap notification if recipient is online
  const io = getIo();
  if (io) {
    emitNewSnap(io, input.recipientId, snap.id, senderId, snap.mediaType);
  }

  return ok(toSnapDto(snap as Snap & { sender: User }));
};

// ── Service: open snap ────────────────────────────────────────────────────────

export const openSnap = async (
  userId: string,
  snapId: string,
): Promise<Result<SnapDto>> => {
  const snap = await prisma.snap.findFirst({ where: { id: snapId } });
  if (!snap) return err(new NotFoundError('Snap'));

  // Only recipient can open
  if (snap.recipientId !== userId) return err(new ForbiddenError('Cannot open this snap'));

  if (snap.status === 'EXPIRED') return err(new BusinessLogicError('Snap has expired'));

  // Generate presigned download URL — valid for view duration + buffer
  const ttlSeconds = snap.duration + 10;
  const mediaUrl = await getPresignedDownloadUrl(snap.mediaKey, ttlSeconds);

  const now = new Date();
  const openExpiresAt = new Date(now.getTime() + (snap.duration + 5) * 1000);

  if (snap.status !== 'OPENED') {
    await prisma.snap.update({
      where: { id: snapId },
      data: { status: 'OPENED', openedAt: now, expiresAt: openExpiresAt },
    });

    // Update streaks
    await updateStreak(snap.senderId, userId);
  }

  const updated = await prisma.snap.findFirst({
    where: { id: snapId },
    include: { sender: true },
  });

  if (!updated) return err(new NotFoundError('Snap'));
  return ok(toSnapDto(updated as Snap & { sender: User }, mediaUrl));
};

// ── Service: screenshot ───────────────────────────────────────────────────────

export const reportScreenshot = async (
  userId: string,
  snapId: string,
): Promise<Result<void>> => {
  const snap = await prisma.snap.findFirst({ where: { id: snapId } });
  if (!snap) return err(new NotFoundError('Snap'));
  if (snap.recipientId !== userId) return err(new ForbiddenError('Not your snap'));

  await prisma.snap.update({
    where: { id: snapId },
    data: { screenshotAt: new Date() },
  });

  // Alert the sender in real time
  const io = getIo();
  if (io) {
    emitSnapScreenshot(io, snap.senderId, snapId, snap.chatId ?? undefined);
  }

  return ok(undefined);
};

// ── Service: streaks ──────────────────────────────────────────────────────────

const updateStreak = async (user1Id: string, user2Id: string): Promise<void> => {
  // Canonical order: sort so (A,B) === (B,A)
  const [a, b] = [user1Id, user2Id].sort();

  const existing = await prisma.snapStreak.findFirst({
    where: { user1Id: a, user2Id: b },
  });

  const now = new Date();

  if (!existing) {
    await prisma.snapStreak.create({
      data: { user1Id: a as string, user2Id: b as string, count: 1, lastSnapAt: now },
    });
    return;
  }

  const hoursSinceLast =
    (now.getTime() - existing.lastSnapAt.getTime()) / (1000 * 60 * 60);

  if (hoursSinceLast <= STREAK_WINDOW_HOURS) {
    await prisma.snapStreak.update({
      where: { id: existing.id },
      data: { count: { increment: 1 }, lastSnapAt: now },
    });
  } else {
    // Streak broken — reset to 1
    await prisma.snapStreak.update({
      where: { id: existing.id },
      data: { count: 1, lastSnapAt: now },
    });
  }

  // Also cache in Redis for fast access in profile views
  const cacheKey = RedisKeys.snapStreak(a as string, b as string);
  const newCount = (existing.count + (hoursSinceLast <= STREAK_WINDOW_HOURS ? 1 : 0));
  await redis.setex(cacheKey, 86400 * 2, String(newCount));
};

export const getStreaks = async (
  userId: string,
): Promise<Result<Array<{ userId: string; username: string; avatarUrl: string | null; count: number; lastSnapAt: string }>>> => {
  const streaks = await prisma.snapStreak.findMany({
    where: {
      OR: [{ user1Id: userId }, { user2Id: userId }],
    },
    include: {
      user1: { select: { id: true, username: true, avatarKey: true } },
      user2: { select: { id: true, username: true, avatarKey: true } },
    },
    orderBy: { count: 'desc' },
  });

  const items = streaks.map((s) => {
    const friend = s.user1Id === userId ? s.user2 : s.user1;
    return {
      userId: friend.id,
      username: friend.username,
      avatarUrl: cdnUrlOrNull(friend.avatarKey),
      count: s.count,
      lastSnapAt: s.lastSnapAt.toISOString(),
    };
  });

  return ok(items);
};
