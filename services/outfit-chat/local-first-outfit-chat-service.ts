// On-device implementation of the Outfit Chat service (R4-A), as part of
// the local-first migration. Replaces POST /outfit-chat with a single
// structured BYOK call — the backend route stays until R7, but the app no
// longer calls it.
//
// Mirrors backend/src/modules/outfit-chat/outfit-chat.service.ts exactly:
// stateless (the client keeps the conversation in useState and sends the
// full history with every question), one createStructuredResponse call per
// question on gpt-4o-mini (the on-device client's default text model —
// lib/ai/model-config.ts, Settings-overridable, same as the backend's
// OPENAI_RESPONSES_MODEL default), reusing the shared prompt builders in
// domain/ai-prompts/outfit-chat.prompts.ts verbatim and the shared answer
// schema in domain/ai-prompts/outfit-chat.schemas.ts. The profile comes
// from the local SQLite row (getProfile) — the device IS the account, so
// there is no client-supplied profileId to ignore, unlike the backend's
// Phase 01B (D5) rule. Outfit details arrive in the request via the
// existing lib/outfit-chat-flow.ts handoff. No SQLite writes, no closet
// access, no images. The key comes from the Keychain BYOK store via
// openAiClient — no developer-owned secret, no API gateway.
//
// One deliberate behaviour change vs the backend: history is capped at the
// 10 most recent turns. The backend never trims a long conversation, and
// on the user's own BYOK key every extra turn costs the user real money —
// the cap keeps a long chat from silently growing the prompt on every
// question. The strict scope rule ("only talk about this outfit") is
// prompt-level and ports for free; no server-side guard is lost.

import { db } from '@/lib/db/client';
import { openAiClient } from '@/lib/ai/openai-client';
import { AiRequestError } from '@/lib/ai/ai-request-error';
import { getProfile } from '@/lib/db/repositories/profiles.repository';
import { buildOutfitChatInstructions, buildOutfitChatUserPrompt } from '@/domain/ai-prompts/outfit-chat.prompts';
import { outfitChatJsonSchema, outfitChatModelSchema } from '@/domain/ai-prompts/outfit-chat.schemas';
import type { ApiResponse, OutfitChatRequest, OutfitChatResponse } from '@/types/api';
import type { OutfitChatService } from '@/services/outfit-chat/outfit-chat-service';

/** Most recent conversation turns sent to the model — see the header comment. */
export const OUTFIT_CHAT_HISTORY_CAP = 10;

function fail(error: unknown): ApiResponse<OutfitChatResponse> {
  // Same convention as services/outfits/local-first-outfits-service.ts's
  // fail(): an AiRequestError keeps its own code — the code is what
  // lib/generation-errors.ts classifies on, and the message alone cannot
  // carry it (the parser embeds raw provider text in the message).
  const code = error instanceof AiRequestError ? error.code : 'OUTFIT_CHAT_FAILED';
  return {
    success: false,
    data: null,
    error: { code, message: error instanceof Error ? error.message : 'Could not get an answer. Please try again.' },
  };
}

export const localFirstOutfitChatService: OutfitChatService = {
  async askQuestion(request: OutfitChatRequest): Promise<ApiResponse<OutfitChatResponse>> {
    try {
      // Same call site as the on-device generation services
      // (lib/outfits-ai/outfits-generation-service.ts): the local profile
      // row is passed to the prompt builders directly — ProfileRow already
      // has exactly the shape formatProfileContext expects.
      const profile = await getProfile(db);

      // The backend never trims history; on the user's own BYOK key that
      // costs the user, so keep only the most recent turns (see header).
      const history = request.history?.slice(-OUTFIT_CHAT_HISTORY_CAP);

      const { answer } = await openAiClient.createStructuredResponse({
        schema: outfitChatModelSchema,
        jsonSchema: {
          name: 'outfit_chat_answer',
          description: 'A stylist\'s direct answer to a follow-up question about a specific recommended outfit.',
          schema: outfitChatJsonSchema,
        },
        instructions: buildOutfitChatInstructions(profile?.gender),
        userContent: [
          {
            type: 'input_text',
            text: buildOutfitChatUserPrompt({
              profile,
              question: request.question,
              history,
              outfitTitle: request.outfitTitle,
              tier: request.tier,
              anchorItem: request.anchorItem,
              keyPieces: request.keyPieces,
              shoes: request.shoes,
              accessories: request.accessories,
              fitNotes: request.fitNotes,
              whyItWorks: request.whyItWorks,
              stylingDirection: request.stylingDirection,
            }),
          },
        ],
        feature: 'outfit-chat',
      });

      return { success: true, data: { answer }, error: null };
    } catch (error) {
      return fail(error);
    }
  },
};
