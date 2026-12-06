import { useMemo, useState } from 'react';
import { View, type DimensionValue } from 'react-native';

import { ClosetItemSheet } from '@/components/closet/closet-item-sheet';
import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { buildAnatomyPieces, isEntirelyOwned, type AnatomyPiece } from '@/lib/outfit-anatomy';
import type { LabeledPiece } from '@/lib/outfit-piece-display';
import { GarmentTile } from './GarmentTile';
import { SuggestedPieceSheet } from './SuggestedPieceSheet';

// ── "The pieces." — DESIGN.md's "The Anatomy of a Look" section ────────────
//
// A disciplined two-column editorial image grid replacing the plain text
// row-list for any screen that wants the full editorial treatment. Still
// built from the exact same `LabeledPiece[]` every outfit surface already
// computes — no new closet-matching or piece-resolution logic, only a
// different presentation of it.

export type PiecesGridProps = {
  pieces: LabeledPiece[];
  /** The anchor piece's own uploaded photo (CreateLookInput.uploadedAnchorImage.publicUrl), when the caller has it — omitted elsewhere, where the anchor tile falls back to the same monochrome illustration as any other image-less piece. */
  anchorImageUrl?: string | null;
  /** Suggestions currently being rematched — shows a loading state on that tile's sheet. */
  regeneratingMatches?: Set<string>;
  /** Persisted per-suggestion feedback, read by the match-preview sheet. */
  matchFeedbackMap?: Record<string, 'up' | 'down' | null>;
  /** Preserves the existing rematch flow (thumbs on a matched item) — omit for view-only contexts. */
  onMatchThumbsUp?: (suggestion: string, matchedItemId: string) => void;
  onMatchThumbsDown?: (suggestion: string, matchedItemId: string) => void;
  /**
   * True when every piece here is already a specific, known-owned wardrobe
   * item by construction (a closet-only generation), rather than an AI
   * suggestion that closet-matching separately attached a candidate to.
   * Changes each owned tile's caption from "Best closet match" to "In your
   * closet" (see GarmentTile's provenanceCaption), and suppresses the
   * section-level "From your wardrobe" statement, which would be redundant
   * once every tile already says so individually.
   */
  isDirectWardrobeReference?: boolean;
};

export function PiecesGrid({
  pieces,
  anchorImageUrl,
  regeneratingMatches,
  matchFeedbackMap,
  onMatchThumbsUp,
  onMatchThumbsDown,
  isDirectWardrobeReference = false,
}: PiecesGridProps) {
  const { theme } = useTheme();
  const [selectedOwned, setSelectedOwned] = useState<{ suggestion: string; confidencePercent: number } | null>(null);
  const [selectedSuggested, setSelectedSuggested] = useState<AnatomyPiece | null>(null);

  const anatomyPieces = useMemo(
    () => buildAnatomyPieces(pieces, anchorImageUrl, isDirectWardrobeReference),
    [pieces, anchorImageUrl, isDirectWardrobeReference],
  );
  const entirelyOwned = !isDirectWardrobeReference && isEntirelyOwned(anatomyPieces);
  // Two columns, always — a disciplined editorial grid reads better with
  // larger imagery and full, unabbreviated garment names than a denser
  // three-column layout would allow (a prior pass's piece-count-based
  // 3-column switch was reverted: it left names truncated and illustrations
  // too small at typical outfit sizes).
  const tileBasis = '48.5%' as DimensionValue;

  // Derived live from `pieces` (not snapshotted at tap time) so the sheet
  // auto-updates after a rematch, matching OutfitPieceListView's own
  // established pattern.
  const currentOwnedItem = selectedOwned
    ? pieces.find((p) => p.value === selectedOwned.suggestion)?.matchedClosetItem ?? null
    : null;
  const isRematching = selectedOwned ? regeneratingMatches?.has(selectedOwned.suggestion) ?? false : false;

  function openMatchPreview(piece: AnatomyPiece) {
    const original = pieces.find((p) => p.value === piece.name);
    setSelectedOwned({ suggestion: piece.name, confidencePercent: original?.confidencePercent ?? 0 });
  }

  // One tap target per tile: an owned piece (direct reference, closet
  // match, or a closet-sourced anchor alike) opens the match-preview sheet;
  // a suggested, unmatched piece opens SuggestedPieceSheet; an unmatched
  // anchor has nothing to show and stays non-interactive.
  function handleTilePress(piece: AnatomyPiece) {
    if (piece.isOwned) {
      openMatchPreview(piece);
    } else if (!piece.isAnchor) {
      setSelectedSuggested(piece);
    }
  }

  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <AppText variant="sectionHeading">The pieces.</AppText>
        <AppText tone="subtle" style={{ fontSize: 12 }}>
          {anatomyPieces.length} {anatomyPieces.length === 1 ? 'piece' : 'pieces'}
        </AppText>
      </View>

      {entirelyOwned ? (
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs }}>
          <AppIcon color={theme.colors.accent} name="check-circle" size={14} />
          <AppText tone="muted" style={{ fontSize: 12 }}>From your wardrobe</AppText>
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
        {anatomyPieces.map((piece) => (
          <View key={piece.key} style={{ flexBasis: tileBasis, flexGrow: 0 }}>
            <GarmentTile
              piece={piece}
              onPress={piece.isOwned || !piece.isAnchor ? handleTilePress : undefined}
            />
          </View>
        ))}
      </View>

      {selectedOwned ? (
        <ClosetItemSheet
          item={currentOwnedItem}
          suggestion={selectedOwned.suggestion}
          isRematching={isRematching}
          thumbsFeedback={matchFeedbackMap?.[selectedOwned.suggestion] ?? null}
          confidencePercent={selectedOwned.confidencePercent}
          onThumbsUp={onMatchThumbsUp && currentOwnedItem ? () => onMatchThumbsUp(selectedOwned.suggestion, currentOwnedItem.id) : undefined}
          onThumbsDown={onMatchThumbsDown && currentOwnedItem ? () => onMatchThumbsDown(selectedOwned.suggestion, currentOwnedItem.id) : undefined}
          onClose={() => setSelectedOwned(null)}
        />
      ) : null}

      {selectedSuggested ? (
        <SuggestedPieceSheet piece={selectedSuggested} onClose={() => setSelectedSuggested(null)} />
      ) : null}
    </View>
  );
}
