import { z } from 'zod';

// The Outfit Chat answer schema — moved here from
// backend/src/modules/outfit-chat/outfit-chat.schemas.ts in R4-A so the
// on-device service (services/outfit-chat/local-first-outfit-chat-service.ts)
// and the backend service share one definition. The backend copy is now a
// re-export shim of this file until R7 removes the backend.

// ~2-4 short sentences — a direct, specific answer, not an essay.
const ANSWER_MAX_LENGTH = 500;

export const outfitChatModelSchema = z.object({
  answer: z.string().min(1).max(ANSWER_MAX_LENGTH),
});

export type OutfitChatModelOutput = z.infer<typeof outfitChatModelSchema>;

export const outfitChatJsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    answer: {
      type: 'string',
      maxLength: ANSWER_MAX_LENGTH,
    },
  },
  required: ['answer'],
} as const;
