// backend/src/websocket/events.ts
// Typed WebSocket event name constants — single source of truth.
// Import these in handlers instead of using raw strings.

export const WsEvents = {
  // Client → Server
  MESSAGE_SEND: 'message:send',
  MESSAGE_READ: 'message:read',
  TYPING_START: 'typing:start',
  TYPING_STOP: 'typing:stop',
  PRESENCE_HEARTBEAT: 'presence:heartbeat',
  CALL_INITIATE: 'call:initiate',
  CALL_ANSWER: 'call:answer',
  CALL_ICE_CANDIDATE: 'call:ice_candidate',
  CALL_END: 'call:end',
  SNAP_DELIVERED: 'snap:delivered',

  // Server → Client
  MESSAGE_NEW: 'message:new',
  MESSAGE_DELIVERED: 'message:delivered',
  MESSAGE_READ_ACK: 'message:read_ack',
  TYPING_INDICATOR: 'typing:indicator',
  PRESENCE_UPDATE: 'presence:update',
  CALL_INCOMING: 'call:incoming',
  CALL_ANSWERED: 'call:answered',
  CALL_ENDED: 'call:ended',
  SNAP_NEW: 'snap:new',
  SNAP_SCREENSHOT: 'snap:screenshot',
  NOTIFICATION_NEW: 'notification:new',
} as const;

export type WsEventName = (typeof WsEvents)[keyof typeof WsEvents];
