// backend/src/websocket/socket.ts
// Socket.io server setup with Redis adapter for horizontal scaling.
// Registers all event handlers per connection.

import { Server as HttpServer } from 'http';
import { Server as SocketServer } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { redisPub, redisSub } from '../config/redis';
import { env } from '../config/env';
import { socketAuthMiddleware } from './socket.middleware';
import { registerPresenceHandlers } from './handlers/presence.handler';
import { registerTypingHandlers } from './handlers/typing.handler';
import { registerMessageHandlers } from './handlers/message.handler';
import { registerCallHandlers } from './handlers/call.handler';
import { registerSnapHandlers } from './handlers/snap.handler';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
} from '../types/socket.d';

export type AppSocketServer = SocketServer<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

let _io: AppSocketServer | null = null;

/**
 * Initialize Socket.io on the existing HTTP server.
 * Call this after Fastify starts listening.
 */
export const initSocketServer = (httpServer: HttpServer): AppSocketServer => {
  const allowedOrigins = env.CORS_ORIGINS.split(',').map((o) => o.trim());

  const io = new SocketServer<
    ClientToServerEvents,
    ServerToClientEvents,
    InterServerEvents,
    SocketData
  >(httpServer, {
    cors: {
      origin: allowedOrigins,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    // Ping timeout/interval — must be longer than client heartbeat interval (20s)
    pingTimeout: 60000,
    pingInterval: 25000,
    // Prefer WebSocket, fall back to long-polling
    transports: ['websocket', 'polling'],
    // Compression for large payloads (media URLs, batch notifications)
    perMessageDeflate: {
      threshold: 1024,
    },
  });

  // Redis adapter — enables broadcasting across multiple server instances
  io.adapter(createAdapter(redisPub, redisSub));

  // JWT auth middleware — runs before any event handlers
  io.use((socket, next) => {
    void socketAuthMiddleware(socket as Parameters<typeof socketAuthMiddleware>[0], next);
  });

  // Register all event handlers per connection
  io.on('connection', (socket) => {
    const user = socket.data.user;
    socket.data.user.displayName = user.displayName; // ensure displayName propagated

    process.stdout.write(`Socket: user ${user.id} connected (${socket.id})\n`);

    registerPresenceHandlers(io, socket);
    registerMessageHandlers(io, socket);
    registerTypingHandlers(io, socket);
    registerCallHandlers(io, socket);
    registerSnapHandlers(io, socket);

    socket.on('disconnect', (reason) => {
      process.stdout.write(`Socket: user ${user.id} disconnected — ${reason}\n`);
    });
  });

  _io = io;
  return io;
};

/**
 * Get the global Socket.io instance.
 * Use this in REST handlers that need to emit real-time events
 * (e.g. after creating a snap via REST, emit snap:new to recipient).
 */
export const getIo = (): AppSocketServer | null => _io;
