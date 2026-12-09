import { labelForKeyPiece, resolveMatch, uniqueLabel } from '@/components/cards/look-result-card-helpers';
import type { LabeledPiece } from '@/lib/outfit-piece-display';
import type { OutfitChatContext } from '@/lib/outfit-chat-flow';
import type { ClosetItem } from '@/types/closet';
import { normalizePiece } from '@/types/look-request';

// ── Chat outfit details — LabeledPiece[] for the chat-scoped destination ────
//
// CP01b (Phase 06 follow-up): the chat-context outfit has no canonical
// Outfit Details route, so the viewer used to degrade to dismiss. The
// chat-scoped details destination (/outfit-chat-details) renders the same
// canonical Anatomy presentation (PiecesGrid + StylistsNote) from the data
// the chat context actually carries — the SecondOpinionSubject's string
// piece lists — matched against the real closet with the same `resolveMatch`
// every other Anatomy surface uses, so ownership captions ("Best closet
// match" / "No closet match") are earned by a real match attempt, never
// inferred. The anchor stays unmatched: the context carries only its
// description, never a closet id, and a fuzzy title guess would be exactly
// the inference the Anatomy rules forbid.

export function buildChatOutfitLabeledPieces(
  context: OutfitChatContext,
  closetItems: ClosetItem[],
  sensitivity?: number,
): LabeledPiece[] {
  const usedLabels = new Set<string>();

  // The anchor row is emitted ONLY when there is a real anchor description
  // (buildLabeledPieces's rule, mirrored here): an empty anchorItem means
  // the outfit is unanchored and gets no fabricated "Starting Piece" row.
  const anchorText = context.anchorItem?.trim() ?? '';
  const anchorPiece: LabeledPiece | null = anchorText
    ? {
        label: 'Starting Piece',
        value: anchorText,
        matchedClosetItem: null,
        confidencePercent: 0,
        matchTier: null,
        isAnchor: true,
      }
    : null;

  // Safety net (mirrors buildLabeledPieces): skip any key piece that
  // duplicates the anchor — the subject is built from a recommendation the
  // backend already deduplicated, but a stale/cached subject could still
  // carry the anchor in both places.
  const normStr = (s: string) =>
    s.toLowerCase().replace(/\s*\(.*?\)\s*/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const normalizedAnchor = normStr(anchorText);

  const keyPieces = (context.keyPieces ?? []).filter((name) => {
    if (!normalizedAnchor) return true;
    const p = normStr(normalizePiece(name).display_name);
    return !(p.startsWith(normalizedAnchor) || normalizedAnchor.startsWith(p));
  });

  const slots: { label: string; value: string }[] = [
    ...keyPieces.map((name, index) => ({
      label: uniqueLabel(labelForKeyPiece(normalizePiece(name), index), usedLabels),
      value: normalizePiece(name).display_name,
    })),
    ...(context.shoes ?? []).map((name, index) => ({
      label: uniqueLabel(index === 0 ? 'Shoes' : `Shoe ${index + 1}`, usedLabels),
      value: normalizePiece(name).display_name,
    })),
    ...(context.accessories ?? []).map((name, index) => ({
      label: uniqueLabel(`Accessory ${index + 1}`, usedLabels),
      value: normalizePiece(name).display_name,
    })),
  ];

  const resolved = slots.map((slot) => {
    const { item, confidencePercent, matchTier } = resolveMatch(normalizePiece(slot.value), closetItems, undefined, sensitivity);
    return { ...slot, matchedClosetItem: item, confidencePercent, matchTier };
  });

  return anchorPiece ? [anchorPiece, ...resolved] : resolved;
}
