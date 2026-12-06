import type { ImmersiveViewerDetail } from '@/components/ui/immersive-viewer-detail-sheet';
import type { LabeledPiece } from '@/lib/outfit-piece-display';
import { formatTierLabel } from '@/lib/outfit-utils';
import type { LookRecommendation } from '@/types/look-request';

// ── Shared outfit → Immersive Outfit Viewer mapping ──────────────────────────
//
// Every entry point (Results, Tier Detail, Trip Results, Week, Home,
// Looks/Lookbook) already computes a LabeledPiece[] via one of the
// existing builders (buildLabeledPieces / buildTripDayLabeledPieces /
// buildPiecesToCheck — lib/outfit-piece-display.ts, look-result-card-
// helpers.ts). This only reshapes already-real data into the viewer's
// detail-sheet shape — DESIGN.md's "do not invent information that is not
// available from the underlying outfit data." The sheet renders `pieces`
// through the same PiecesGrid/StylistsNote components every other outfit
// surface uses (DESIGN.md's "The Anatomy of a Look"), so the full
// LabeledPiece[] is passed through as-is — no flattening.

export function buildViewerDetailFromRecommendation(
  recommendation: LookRecommendation,
  labeledPieces: LabeledPiece[],
  options?: {
    anchorImageUrl?: string | null;
    stylistName?: string | null;
    regeneratingMatches?: Set<string>;
    matchFeedbackMap?: Record<string, 'up' | 'down' | null>;
    onMatchThumbsUp?: (suggestion: string, matchedItemId: string) => void;
    onMatchThumbsDown?: (suggestion: string, matchedItemId: string) => void;
    isDirectWardrobeReference?: boolean;
  },
): ImmersiveViewerDetail {
  return {
    title: recommendation.title,
    subtitle: formatTierLabel(recommendation.tier),
    pieces: labeledPieces,
    whyItWorks: recommendation.whyItWorks,
    stylingDirection: recommendation.stylingDirection,
    fitNotes: recommendation.fitNotes,
    ...options,
  };
}
