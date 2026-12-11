import { canUseRealApi } from '@/lib/api/api-client';
import { mockOutfitChatService } from '@/services/outfit-chat/mock-outfit-chat-service';
import type { OutfitChatService } from '@/services/outfit-chat/outfit-chat-service';

// Backend removed (no server-side code) -- local-first is the only real
// implementation now. The require() stays runtime-only (never a top-level
// import): the local-first module transitively imports expo-sqlite, which
// vitest's transform cannot parse, so any test that imports this module
// unmocked needs the catch below to resolve to something vitest CAN load
// -- the mock service. In the real app this require() always succeeds and
// the catch is never reached.
function resolveOutfitChatService(): OutfitChatService {
  if (!canUseRealApi()) return mockOutfitChatService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/outfit-chat/local-first-outfit-chat-service').localFirstOutfitChatService;
  } catch {
    return mockOutfitChatService;
  }
}

export const outfitChatService: OutfitChatService = resolveOutfitChatService();
export type { OutfitChatService } from '@/services/outfit-chat/outfit-chat-service';
