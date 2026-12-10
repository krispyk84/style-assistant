import { canUseRealApi } from '@/lib/api/api-client';
import { apiOutfitChatService } from '@/services/outfit-chat/api-outfit-chat-service';
import { mockOutfitChatService } from '@/services/outfit-chat/mock-outfit-chat-service';
import type { OutfitChatService } from '@/services/outfit-chat/outfit-chat-service';

// Local-first migration (R4-A, full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.
function resolveOutfitChatService(): OutfitChatService {
  if (!canUseRealApi()) return mockOutfitChatService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/outfit-chat/local-first-outfit-chat-service').localFirstOutfitChatService;
  } catch {
    return apiOutfitChatService;
  }
}

export const outfitChatService: OutfitChatService = resolveOutfitChatService();
export type { OutfitChatService } from '@/services/outfit-chat/outfit-chat-service';
