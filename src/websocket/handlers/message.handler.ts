// backend/src/websocket/handlers/message.handler.ts
// Real-time message sending and read-receipt handling via Socket.io.

import type { Server, Socket } from 'socket.io';
import { WsEvents } from '../events';
import {
  persistWebSocketMessage,
  getChatMemberIds,
  markMessageRead,
} from '../../modules/messaging/messaging.service';
import { isUserOnline } from './presence.handler';
import { getNotificationQueue } from '../../config/bullmq';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
  MessageSendPayload,
  MessageReadPayload,
} from '../../types/socket.d';

type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

export const registerMessageHandlers = (io: AppServer, socket: AppSocket): void => {
  const sender = socket.data.user;

  socket.on(WsEvents.MESSAGE_SEND, (payload: MessageSendPayload) => {
    void handleMessageSend(io, socket, sender, payload);
  });

  socket.on(WsEvents.MESSAGE_READ, (payload: MessageReadPayload) => {
    void handleMessageRead(io, socket, sender.id, payload);
  });
};

const handleMessageSend = async (
  io: AppServer,
  socket: AppSocket,
  sender: SocketData['user'],
  payload: MessageSendPayload,
): Promise<void> => {
  const { chatId, content, type = 'TEXT', replyToId, mediaUrl } = payload;

  // Persist message to DB
  const result = await persistWebSocketMessage(sender.id, chatId, {
    content,
    type: type as 'TEXT' | 'IMAGE' | 'VIDEO' | 'AUDIO' | 'DOCUMENT' | 'POST_SHARE',
    replyToId,
    mediaUrl,
  });

  if (!result.ok) {
    socket.emit('message:new' as never, { error: result.error.message } as never);
    return;
  }

  const msg = result.data;

  // Get all chat members to broadcast to
  const memberIds = await getChatMemberIds(chatId);

  const broadcastPayload = {
    messageId: msg.id,
    chatId,
    sender: {
      id: sender.id,
      username: sender.username,
      avatarKey: sender.avatarKey,
    },
    content: msg.content ?? undefined,
    type: msg.type,
    mediaUrl: msg.mediaUrl ?? undefined,
    replyToId: msg.replyToId ?? undefined,
    timestamp: msg.createdAt,
  };

  // Broadcast to all members
  for (const memberId of memberIds) {
    io.to(`user:${memberId}`).emit(WsEvents.MESSAGE_NEW, broadcastPayload);
  }

  // Queue push notifications for offline members
  const notificationQueue = getNotificationQueue();
  for (const memberId of memberIds) {
    if (memberId === sender.id) continue;
    const online = await isUserOnline(memberId);
    if (!online) {
      await notificationQueue.add('push-notification', {
        userId: memberId,
        type: 'message',
        actorId: sender.id,
        entityId: chatId,
        entityType: 'chat',
        title: sender.displayName,
        body: content ?? '📎 Media',
        data: { chatId, messageId: msg.id, type: 'new_message' },
      });
    }
  }
};

const handleMessageRead = async (
  io: AppServer,
  _socket: AppSocket,
  userId: string,
  payload: MessageReadPayload,
): Promise<void> => {
  const { messageId, chatId } = payload;

  await markMessageRead(userId, chatId, messageId);

  const readAt = new Date().toISOString();

  // Notify all chat members of the read receipt
  const memberIds = await getChatMemberIds(chatId);
  for (const memberId of memberIds) {
    io.to(`user:${memberId}`).emit(WsEvents.MESSAGE_READ_ACK, {
      messageId,
      readAt,
      readBy: userId,
    });
  }
};
