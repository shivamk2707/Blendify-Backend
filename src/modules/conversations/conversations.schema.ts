// backend/src/modules/conversations/conversations.schema.ts
import { z } from 'zod';

// ── Request schemas ───────────────────────────────────────────────────────────

export const CreateConversationSchema = z.object({
  participant_user_id: z.string().uuid('Invalid user ID'),
});

export const SendMessageSchema = z.object({
  type: z.enum(['text', 'image', 'video', 'audio', 'file']),
  text: z.string().min(1).max(4096).optional(),
  media_url: z.string().url().optional(),
  media_thumbnail_url: z.string().url().optional(),
  reply_to_message_id: z.string().uuid().optional(),
}).refine(
  (d) => d.type === 'text' ? !!d.text : !!d.media_url,
  { message: 'text is required for text messages; media_url required for media messages' },
);

export const MessageQuerySchema = z.object({
  limit: z.string().optional().transform((v) => Math.min(Number(v ?? '30'), 100)),
  before: z.string().optional(), // message ID cursor
});

export const ConversationIdParamSchema = z.object({
  conversationId: z.string().uuid(),
});

export const MessageIdParamSchema = z.object({
  messageId: z.string().uuid(),
});

// ── Inferred types ────────────────────────────────────────────────────────────

export type CreateConversationInput = z.infer<typeof CreateConversationSchema>;
export type SendMessageInput = z.infer<typeof SendMessageSchema>;
export type MessageQuery = z.infer<typeof MessageQuerySchema>;

// ── Fastify JSON schemas (for Swagger) ────────────────────────────────────────

export const listConversationsJsonSchema = {
  tags: ['conversations'],
  summary: 'List conversations for the current user',
  security: [{ bearerAuth: [] }],
};

export const createConversationJsonSchema = {
  tags: ['conversations'],
  summary: 'Get or create a 1-on-1 conversation',
  security: [{ bearerAuth: [] }],
  body: {
    type: 'object',
    required: ['participant_user_id'],
    properties: {
      participant_user_id: { type: 'string' },
    },
  },
};

export const listMessagesJsonSchema = {
  tags: ['conversations'],
  summary: 'List messages in a conversation',
  security: [{ bearerAuth: [] }],
};

export const sendMessageJsonSchema = {
  tags: ['conversations'],
  summary: 'Send a message in a conversation',
  security: [{ bearerAuth: [] }],
};

export const markReadJsonSchema = {
  tags: ['conversations'],
  summary: 'Mark conversation as read',
  security: [{ bearerAuth: [] }],
};

export const deleteMessageJsonSchema = {
  tags: ['conversations'],
  summary: 'Soft-delete a message',
  security: [{ bearerAuth: [] }],
};
