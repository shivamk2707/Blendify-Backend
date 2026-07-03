// backend/src/websocket/handlers/snap.handler.ts
// Snap delivery confirmation events via WebSocket.
// Snaps are created via REST (POST /v1/snaps). Socket is used for
// real-time delivery acknowledgement and screenshot alerts.

import type { Server, Socket } from 'socket.io';
import { prisma } from '../../config/database';
import { WsEvents } from '../events';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
  SnapDeliveredPayload,
} from '../../types/socket.d';

type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

export const registerSnapHandlers = (io: AppServer, socket: AppSocket): void => {
  const userId = socket.data.user.id;

  socket.on(WsEvents.SNAP_DELIVERED, (payload: SnapDeliveredPayload) => {
    void handleSnapDelivered(io, userId, payload);
  });
};

const handleSnapDelivered = async (
  io: AppServer,
  recipientId: string,
  payload: SnapDeliveredPayload,
): Promise<void> => {
  const { snapId } = payload;

  const snap = await prisma.snap.findFirst({
    where: { id: snapId, recipientId },
  });

  if (!snap) return;

  // Update snap status to DELIVERED
  await prisma.snap.update({
    where: { id: snapId },
    data: { status: 'DELIVERED' },
  });

  // Notify sender of delivery
  io.to(`user:${snap.senderId}`).emit(WsEvents.MESSAGE_DELIVERED, {
    messageId: snapId,
    deliveredAt: new Date().toISOString(),
  });
};

/**
 * Emit a new snap notification to the recipient.
 * Called from the snaps REST service after creating a snap.
 */
export const emitNewSnap = (
  io: AppServer,
  recipientId: string,
  snapId: string,
  senderId: string,
  mediaType: string,
): void => {
  io.to(`user:${recipientId}`).emit(WsEvents.SNAP_NEW, {
    snapId,
    senderId,
    mediaType,
  });
};

/**
 * Emit screenshot alert to snap sender.
 * Called from the snaps REST service when a screenshot is reported.
 */
export const emitSnapScreenshot = (
  io: AppServer,
  senderId: string,
  snapId: string,
  chatId?: string,
): void => {
  io.to(`user:${senderId}`).emit(WsEvents.SNAP_SCREENSHOT, {
    snapId,
    ...(chatId ? { chatId } : {}),
  });
};
