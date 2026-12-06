import type { ImmersiveViewerDetail, ImmersiveViewerDetailPiece } from '@/components/ui/immersive-viewer-detail-sheet';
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
// available from the underlying outfit data."

export function piecesToViewerPieces(pieces: LabeledPiece[]): ImmersiveViewerDetailPiece[] {
  return pieces
    .filter((piece) => !piece.isAnchor)
    .map((piece) => ({ label: piece.label, value: piece.value, owned: Boolean(piece.matchedClosetItem) }));
}

export function buildViewerDetailFromRecommendation(
  recommendation: LookRecommendation,
  labeledPieces: LabeledPiece[],
): ImmersiveViewerDetail {
  return {
    title: recommendation.title,
    subtitle: formatTierLabel(recommendation.tier),
    pieces: piecesToViewerPieces(labeledPieces),
    whyItWorks: recommendation.whyItWorks,
    stylingDirection: recommendation.stylingDirection,
    fitNotes: recommendation.fitNotes,
  };
}
