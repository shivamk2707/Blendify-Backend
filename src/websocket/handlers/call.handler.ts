// backend/src/websocket/handlers/call.handler.ts
// WebRTC signalling relay — forwards SDP offers, answers, and ICE candidates
// between peers. The server acts as a signalling-only relay; media flows P2P.

import type { Server, Socket } from 'socket.io';
import { prisma } from '../../config/database';
import { WsEvents } from '../events';
import { isUserOnline } from './presence.handler';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
  CallInitiatePayload,
  CallAnswerPayload,
  CallIceCandidatePayload,
  CallEndPayload,
} from '../../types/socket.d';

type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

export const registerCallHandlers = (io: AppServer, socket: AppSocket): void => {
  const caller = socket.data.user;

  socket.on(WsEvents.CALL_INITIATE, (payload: CallInitiatePayload) => {
    void handleCallInitiate(io, socket, caller, payload);
  });

  socket.on(WsEvents.CALL_ANSWER, (payload: CallAnswerPayload) => {
    void handleCallAnswer(io, socket, caller.id, payload);
  });

  socket.on(WsEvents.CALL_ICE_CANDIDATE, (payload: CallIceCandidatePayload) => {
    void handleIceCandidate(io, caller.id, payload);
  });

  socket.on(WsEvents.CALL_END, (payload: CallEndPayload) => {
    void handleCallEnd(io, socket, caller.id, payload);
  });
};

const handleCallInitiate = async (
  io: AppServer,
  socket: AppSocket,
  caller: SocketData['user'],
  payload: CallInitiatePayload,
): Promise<void> => {
  const { targetUserId, callType, sdpOffer } = payload;

  // Check callee is online
  const online = await isUserOnline(targetUserId);
  if (!online) {
    // Create missed call record
    await prisma.call.create({
      data: {
        callerId: caller.id,
        calleeId: targetUserId,
        type: callType,
        status: 'MISSED',
        endedAt: new Date(),
      },
    });
    socket.emit(WsEvents.CALL_ENDED, { callId: 'N/A', reason: 'missed' });
    return;
  }

  // Persist call record
  const call = await prisma.call.create({
    data: {
      callerId: caller.id,
      calleeId: targetUserId,
      type: callType,
      status: 'RINGING',
    },
  });

  // Forward to callee's device(s)
  io.to(`user:${targetUserId}`).emit(WsEvents.CALL_INCOMING, {
    callId: call.id,
    callerId: caller.id,
    callerName: caller.displayName,
    callType,
    sdpOffer,
  });
};

const handleCallAnswer = async (
  io: AppServer,
  _socket: AppSocket,
  calleeId: string,
  payload: CallAnswerPayload,
): Promise<void> => {
  const { callId, sdpAnswer } = payload;

  const call = await prisma.call.findFirst({ where: { id: callId } });
  if (!call) return;

  await prisma.call.update({
    where: { id: callId },
    data: { status: 'ANSWERED', answeredAt: new Date() },
  });

  // Forward SDP answer to the original caller
  io.to(`user:${call.callerId}`).emit(WsEvents.CALL_ANSWERED, { callId, sdpAnswer });
};

const handleIceCandidate = async (
  io: AppServer,
  senderId: string,
  payload: CallIceCandidatePayload,
): Promise<void> => {
  const { callId, candidate } = payload;

  const call = await prisma.call.findFirst({ where: { id: callId } });
  if (!call) return;

  // Forward ICE candidate to the other party
  const targetId = call.callerId === senderId ? call.calleeId : call.callerId;
  io.to(`user:${targetId}`).emit(WsEvents.CALL_ICE_CANDIDATE, { callId, candidate });
};

const handleCallEnd = async (
  io: AppServer,
  socket: AppSocket,
  enderId: string,
  payload: CallEndPayload,
): Promise<void> => {
  const { callId } = payload;

  const call = await prisma.call.findFirst({ where: { id: callId } });
  if (!call) return;

  const endedAt = new Date();
  const durationSecs = call.answeredAt
    ? Math.floor((endedAt.getTime() - call.answeredAt.getTime()) / 1000)
    : 0;

  await prisma.call.update({
    where: { id: callId },
    data: { status: 'ENDED', endedAt, durationSecs },
  });

  // Notify the other party
  const targetId = call.callerId === enderId ? call.calleeId : call.callerId;
  io.to(`user:${targetId}`).emit(WsEvents.CALL_ENDED, { callId, reason: 'hung_up' });
};
