import type { ImmersiveViewerDetail } from '@/components/ui/immersive-viewer-detail-sheet';
import { buildEditorialOutfitTitle, formatTierLabel } from '@/lib/outfit-utils';
import type { LookRecommendation } from '@/types/look-request';

// ── Shared outfit → Immersive Outfit Viewer mapping ──────────────────────────
//
// Every entry point (Results, Tier Detail, Trip Results, Week, Home,
// Looks/Lookbook) already computes this from a `LookRecommendation` it
// already has — DESIGN.md's "do not invent information that is not
// available from the underlying outfit data." The sheet's own title reuses
// the same deterministic editorial-title formatting the canonical Outfit
// Details screen uses (`buildEditorialOutfitTitle`, lib/outfit-utils.ts) —
// never the full, sometimes-sentence-length AI-generated title repeated a
// second time. The full garment breakdown (pieces grid) no longer renders
// inline here — that's what "Outfit details" (the sheet's own prominent
// navigation action) leads to; duplicating it in both places was the exact
// "legacy, disconnected experience" confusion a later design pass corrected
// (see DESIGN.md's "Bidirectional navigation" section).

export function buildViewerDetailFromRecommendation(
  recommendation: LookRecommendation,
  options?: {
    stylistName?: string | null;
  },
): ImmersiveViewerDetail {
  return {
    title: buildEditorialOutfitTitle(recommendation),
    subtitle: formatTierLabel(recommendation.tier),
    whyItWorks: recommendation.whyItWorks,
    stylingDirection: recommendation.stylingDirection,
    fitNotes: recommendation.fitNotes,
    ...options,
  };
}
