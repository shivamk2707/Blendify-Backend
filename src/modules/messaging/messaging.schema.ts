// backend/src/modules/messaging/messaging.schema.ts
// Zod schemas for messaging module — chats, messages, members.

import { z } from 'zod';

// ── Request schemas ──────────────────────────────────────────────────────────

export const CreateChatSchema = z.object({
  type: z.enum(['DM', 'GROUP']),
  // For DM: single userId. For GROUP: array of userIds (min 2 others)
  memberIds: z
    .array(z.string().uuid())
    .min(1, 'At least one member is required')
    .max(256, 'Maximum 256 members in a group'),
  // Group-only fields
  name: z.string().min(1).max(100).optional(),
});

export const UpdateChatSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  avatarKey: z.string().optional(),
});

export const ChatIdParamSchema = z.object({
  id: z.string().uuid('Invalid chat ID'),
});

export const SendMessageSchema = z.object({
  content: z.string().max(4096).optional(),
  type: z
    .enum(['TEXT', 'IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT', 'POST_SHARE'])
    .default('TEXT'),
  mediaUrl: z.string().url().optional(),
  replyToId: z.string().uuid().optional(),
}).refine(
  (d) => d.content || d.mediaUrl,
  { message: 'Message must have content or media' },
);

export const MessageIdParamSchema = z.object({
  messageId: z.string().uuid('Invalid message ID'),
});

export const AddMembersSchema = z.object({
  userIds: z.array(z.string().uuid()).min(1).max(50),
});

export const UpdateMemberRoleSchema = z.object({
  role: z.enum(['MEMBER', 'ADMIN']),
});

export const MuteSchema = z.object({
  // Duration in minutes: 60 = 1h, 480 = 8h, 10080 = 1 week, -1 = forever
  durationMinutes: z.number().int().refine((v) => [-1, 60, 480, 10080].includes(v), {
    message: 'Duration must be 60, 480, 10080, or -1 (forever)',
  }),
});

export const ChatPaginationSchema = z.object({
  cursor: z.string().optional(),
  limit: z.string().optional().transform((v) => Math.min(Number(v ?? 20), 50)),
});

// ── Inferred types ────────────────────────────────────────────────────────────

export type CreateChatInput = z.infer<typeof CreateChatSchema>;
export type UpdateChatInput = z.infer<typeof UpdateChatSchema>;
export type SendMessageInput = z.infer<typeof SendMessageSchema>;
export type AddMembersInput = z.infer<typeof AddMembersSchema>;
export type UpdateMemberRoleInput = z.infer<typeof UpdateMemberRoleSchema>;
export type MuteInput = z.infer<typeof MuteSchema>;

// ── Response DTOs ─────────────────────────────────────────────────────────────

export const ChatMemberDtoSchema = z.object({
  userId: z.string(),
  username: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
  role: z.enum(['MEMBER', 'ADMIN', 'OWNER']),
  joinedAt: z.string(),
});

export const ChatDtoSchema = z.object({
  id: z.string(),
  type: z.enum(['DM', 'GROUP']),
  name: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  members: z.array(ChatMemberDtoSchema),
  lastMessage: z
    .object({
      id: z.string(),
      content: z.string().nullable(),
      type: z.string(),
      senderId: z.string(),
      createdAt: z.string(),
    })
    .nullable(),
  unreadCount: z.number(),
  isMuted: z.boolean(),
  createdAt: z.string(),
});

export const MessageDtoSchema = z.object({
  id: z.string(),
  chatId: z.string(),
  senderId: z.string(),
  senderUsername: z.string(),
  senderAvatarUrl: z.string().nullable(),
  content: z.string().nullable(),
  type: z.string(),
  mediaUrl: z.string().nullable(),
  replyToId: z.string().nullable(),
  deliveredAt: z.string().nullable(),
  readCount: z.number(),
  createdAt: z.string(),
});

export type ChatDto = z.infer<typeof ChatDtoSchema>;
export type MessageDto = z.infer<typeof MessageDtoSchema>;
export type ChatMemberDto = z.infer<typeof ChatMemberDtoSchema>;

// ── Fastify JSON schemas ──────────────────────────────────────────────────────

export const listChatsJsonSchema = {
  tags: ['messaging'],
  summary: 'List chats sorted by last message',
  security: [{ bearerAuth: [] }],
};

export const createChatJsonSchema = {
  tags: ['messaging'],
  summary: 'Create a DM or group chat',
  security: [{ bearerAuth: [] }],
  body: {
    type: 'object',
    required: ['type', 'memberIds'],
    properties: {
      type: { type: 'string', enum: ['DM', 'GROUP'] },
      memberIds: { type: 'array', items: { type: 'string' } },
      name: { type: 'string' },
    },
  },
};

export const getChatJsonSchema = {
  tags: ['messaging'],
  summary: 'Get chat metadata',
  security: [{ bearerAuth: [] }],
  params: {
    type: 'object',
    required: ['id'],
    properties: { id: { type: 'string' } },
  },
};

export const listMessagesJsonSchema = {
  tags: ['messaging'],
  summary: 'Get message history (cursor paginated)',
  security: [{ bearerAuth: [] }],
};

export const sendMessageJsonSchema = {
  tags: ['messaging'],
  summary: 'Send a message (REST fallback — prefer WebSocket)',
  security: [{ bearerAuth: [] }],
};
