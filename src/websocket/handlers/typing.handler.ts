// backend/src/websocket/handlers/typing.handler.ts
// Typing indicators — broadcasts start/stop to all chat members.
// Uses a short Redis TTL to auto-clear stale typing states.

import type { Server, Socket } from 'socket.io';
import { redis, RedisKeys } from '../../config/redis';
import { WsEvents } from '../events';
import { getChatMemberIds } from '../../modules/messaging/messaging.service';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
  TypingPayload,
} from '../../types/socket.d';

type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

const TYPING_TTL_SECONDS = 8; // auto-clear if stop event never arrives

export const registerTypingHandlers = (io: AppServer, socket: AppSocket): void => {
  const userId = socket.data.user.id;

  socket.on(WsEvents.TYPING_START, (payload: TypingPayload) => {
    void handleTypingStart(io, socket, userId, payload.chatId);
  });

  socket.on(WsEvents.TYPING_STOP, (payload: TypingPayload) => {
    void handleTypingStop(io, socket, userId, payload.chatId);
  });

  // Clear all typing indicators when user disconnects
  socket.on('disconnect', () => {
    void clearAllTyping(io, socket, userId);
  });
};

const broadcastTyping = async (
  io: AppServer,
  chatId: string,
  userId: string,
  isTyping: boolean,
): Promise<void> => {
  const memberIds = await getChatMemberIds(chatId);

  for (const memberId of memberIds) {
    if (memberId !== userId) {
      io.to(`user:${memberId}`).emit(WsEvents.TYPING_INDICATOR, {
        chatId,
        userId,
        isTyping,
      });
    }
  }
};

const handleTypingStart = async (
  io: AppServer,
  socket: AppSocket,
  userId: string,
  chatId: string,
): Promise<void> => {
  const key = RedisKeys.typing(chatId, userId);

  // Set typing with TTL — if stop never arrives (e.g. crash), auto-expires
  await redis.setex(key, TYPING_TTL_SECONDS, '1');

  await broadcastTyping(io, chatId, userId, true);
};

const handleTypingStop = async (
  io: AppServer,
  socket: AppSocket,
  userId: string,
  chatId: string,
): Promise<void> => {
  const key = RedisKeys.typing(chatId, userId);
  await redis.del(key);
  await broadcastTyping(io, chatId, userId, false);
};

const clearAllTyping = async (
  io: AppServer,
  socket: AppSocket,
  userId: string,
): Promise<void> => {
  // Find all typing keys for this user across all chats using scan
  let cursor = '0';
  do {
    const [newCursor, keys] = await redis.scan(
      cursor,
      'MATCH',
      `typing:*:${userId}`,
      'COUNT',
      50,
    );
    cursor = newCursor;

    for (const key of keys) {
      // Extract chatId from key pattern "typing:{chatId}:{userId}"
      const parts = key.split(':');
      if (parts.length >= 3) {
        const chatId = parts[1];
        await redis.del(key);
        await broadcastTyping(io, chatId, userId, false);
      }
    }
  } while (cursor !== '0');
};
