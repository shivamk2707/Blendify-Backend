// backend/src/websocket/handlers/presence.handler.ts
// Online/offline presence tracking via Redis.
// Each connected socket sets a TTL key; heartbeats renew it.
// When the key expires (no heartbeat) the user is considered offline.

import type { Server, Socket } from 'socket.io';
import { redis, RedisKeys } from '../../config/redis';
import { WsEvents } from '../events';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
} from '../../types/socket.d';

type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

// A user is considered online if their Redis key exists.
// Heartbeat must arrive every 20s from client; TTL is 35s (grace window).
const PRESENCE_TTL_SECONDS = 35;

export const registerPresenceHandlers = (io: AppServer, socket: AppSocket): void => {
  const userId = socket.data.user.id;

  // Mark user online when they connect
  void setOnline(io, userId);

  // Join a personal room so we can target this user from other handlers
  void socket.join(`user:${userId}`);

  // Client sends heartbeat every 20s to maintain online status
  socket.on(WsEvents.PRESENCE_HEARTBEAT, () => {
    void refreshPresence(userId);
  });

  // Mark offline on disconnect
  socket.on('disconnect', () => {
    void setOffline(io, userId, socket);
  });
};

const setOnline = async (io: AppServer, userId: string): Promise<void> => {
  await redis.setex(RedisKeys.userOnline(userId), PRESENCE_TTL_SECONDS, '1');
  await redis.set(RedisKeys.userLastSeen(userId), new Date().toISOString());

  // Broadcast to all connected clients who care about this user's presence
  io.emit(WsEvents.PRESENCE_UPDATE, {
    userId,
    isOnline: true,
  });
};

const refreshPresence = async (userId: string): Promise<void> => {
  await redis.setex(RedisKeys.userOnline(userId), PRESENCE_TTL_SECONDS, '1');
};

const setOffline = async (
  io: AppServer,
  userId: string,
  socket: AppSocket,
): Promise<void> => {
  // Only mark offline if this was the user's last active connection
  // (they might be connected from multiple devices)
  const rooms = io.sockets.adapter.rooms;
  const userRoom = rooms.get(`user:${userId}`);
  const remainingSockets = userRoom ? userRoom.size : 0;

  if (remainingSockets === 0) {
    await redis.del(RedisKeys.userOnline(userId));
    const lastSeen = new Date().toISOString();
    await redis.set(RedisKeys.userLastSeen(userId), lastSeen);

    io.emit(WsEvents.PRESENCE_UPDATE, {
      userId,
      isOnline: false,
      lastSeen,
    });
  }
};

/**
 * Check if a user is currently online.
 * Called by other handlers (messaging, calls) to determine delivery status.
 */
export const isUserOnline = async (userId: string): Promise<boolean> => {
  const exists = await redis.exists(RedisKeys.userOnline(userId));
  return exists === 1;
};

/**
 * Get last seen timestamp for a user.
 */
export const getUserLastSeen = async (userId: string): Promise<string | null> => {
  return redis.get(RedisKeys.userLastSeen(userId));
};
