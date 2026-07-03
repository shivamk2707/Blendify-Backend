// backend/src/types/socket.d.ts
// Typed Socket.io event definitions.
// Import these types in socket handlers to get full type safety.

import type { AuthUser } from './index';

// =============================================================================
// CLIENT → SERVER EVENTS (what the client can emit)
// =============================================================================
export interface ClientToServerEvents {
  'message:send': (payload: MessageSendPayload) => void;
  'message:read': (payload: MessageReadPayload) => void;
  'typing:start': (payload: TypingPayload) => void;
  'typing:stop': (payload: TypingPayload) => void;
  'presence:heartbeat': () => void;
  'call:initiate': (payload: CallInitiatePayload) => void;
  'call:answer': (payload: CallAnswerPayload) => void;
  'call:ice_candidate': (payload: CallIceCandidatePayload) => void;
  'call:end': (payload: CallEndPayload) => void;
  'snap:delivered': (payload: SnapDeliveredPayload) => void;
}

// =============================================================================
// SERVER → CLIENT EVENTS (what the server can emit)
// =============================================================================
export interface ServerToClientEvents {
  'message:new': (payload: NewMessagePayload) => void;
  'message:delivered': (payload: MessageDeliveredPayload) => void;
  'message:read_ack': (payload: MessageReadAckPayload) => void;
  'typing:indicator': (payload: TypingIndicatorPayload) => void;
  'presence:update': (payload: PresenceUpdatePayload) => void;
  'call:incoming': (payload: IncomingCallPayload) => void;
  'call:answered': (payload: CallAnsweredPayload) => void;
  'call:ice_candidate': (payload: CallIceCandidatePayload) => void;
  'call:ended': (payload: CallEndedPayload) => void;
  'snap:new': (payload: NewSnapPayload) => void;
  'snap:screenshot': (payload: SnapScreenshotPayload) => void;
  'notification:new': (payload: NewNotificationPayload) => void;
}

// =============================================================================
// INTER-SERVER EVENTS (for Socket.io cluster with Redis adapter)
// =============================================================================
export type InterServerEvents = Record<string, never>;

// =============================================================================
// SOCKET DATA (per-socket state)
// =============================================================================
export interface SocketData {
  user: AuthUser;
}

// =============================================================================
// PAYLOAD TYPES
// =============================================================================

export interface MessageSendPayload {
  chatId: string;
  content?: string;
  type: string;
  replyToId?: string;
  mediaUrl?: string;
}

export interface MessageReadPayload {
  messageId: string;
  chatId: string;
}

export interface TypingPayload {
  chatId: string;
}

export interface CallInitiatePayload {
  targetUserId: string;
  callType: 'VOICE' | 'VIDEO';
  sdpOffer: string;
}

export interface CallAnswerPayload {
  callId: string;
  sdpAnswer: string;
}

export interface CallIceCandidatePayload {
  callId: string;
  candidate: RTCIceCandidateInit;
}

export interface CallEndPayload {
  callId: string;
}

export interface SnapDeliveredPayload {
  snapId: string;
}

export interface NewMessagePayload {
  messageId: string;
  chatId: string;
  sender: { id: string; username: string; avatarKey: string | null };
  content?: string;
  type: string;
  mediaUrl?: string;
  replyToId?: string;
  timestamp: string;
}

export interface MessageDeliveredPayload {
  messageId: string;
  deliveredAt: string;
}

export interface MessageReadAckPayload {
  messageId: string;
  readAt: string;
  readBy: string; // userId
}

export interface TypingIndicatorPayload {
  chatId: string;
  userId: string;
  isTyping: boolean;
}

export interface PresenceUpdatePayload {
  userId: string;
  isOnline: boolean;
  lastSeen?: string;
}

export interface IncomingCallPayload {
  callId: string;
  callerId: string;
  callerName: string;
  callType: 'VOICE' | 'VIDEO';
  sdpOffer: string;
}

export interface CallAnsweredPayload {
  callId: string;
  sdpAnswer: string;
}

export interface CallEndedPayload {
  callId: string;
  reason: 'hung_up' | 'declined' | 'missed' | 'error';
}

export interface NewSnapPayload {
  snapId: string;
  senderId: string;
  mediaType: string;
}

export interface SnapScreenshotPayload {
  snapId: string;
  chatId?: string;
}

export interface NewNotificationPayload {
  id: string;
  type: string;
  actorId?: string;
  entityId?: string;
  entityType?: string;
  message?: string;
  createdAt: string;
}
