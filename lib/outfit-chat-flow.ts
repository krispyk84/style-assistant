import type { SecondOpinionSubject } from '@/types/api';

export type OutfitChatContext = SecondOpinionSubject & {
  sketchImageUrl?: string | null;
};

// One-way handoff: a card sets the outfit context right before navigating to
// /outfit-chat, and the new screen reads it once on mount — mirrors
// lib/camera-capture-result.ts's push/pop data handoff, but with no result
// coming back the other way.

let _pendingContext: OutfitChatContext | null = null;

// A second one-way handoff for the chat-scoped details destination (CP01b):
// OutfitChatScreen stashes the same context right before opening the viewer
// (which navigates to /outfit-chat-details via detailHref), and the details
// screen reads it once on mount. Same pattern as the chat context above —
// the destination only exists inside the chat flow, so a stale deep link
// reads nothing and renders the not-found state instead of a wrong outfit.
let _pendingDetailsContext: OutfitChatContext | null = null;

export const outfitChatFlow = {
  setPendingContext(context: OutfitChatContext) {
    _pendingContext = context;
  },
  consumePendingContext(): OutfitChatContext | null {
    const context = _pendingContext;
    _pendingContext = null;
    return context;
  },
  setPendingDetailsContext(context: OutfitChatContext) {
    _pendingDetailsContext = context;
  },
  consumePendingDetailsContext(): OutfitChatContext | null {
    const context = _pendingDetailsContext;
    _pendingDetailsContext = null;
    return context;
  },
};
