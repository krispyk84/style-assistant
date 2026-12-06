import { useMemo, useState } from 'react';
import { View, type DimensionValue } from 'react-native';

import { ClosetItemSheet } from '@/components/closet/closet-item-sheet';
import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { buildAnatomyPieces, isEntirelyOwned, type AnatomyPiece } from '@/lib/outfit-anatomy';
import type { LabeledPiece } from '@/lib/outfit-piece-display';
import { GarmentTile } from './GarmentTile';
import { SuggestedPieceSheet } from './SuggestedPieceSheet';

// ── "The pieces." — DESIGN.md's "The Anatomy of a Look" section ────────────
//
// A disciplined image grid replacing the plain text row-list for any screen
// that wants the full editorial treatment. Still built from the exact same
// `LabeledPiece[]` every outfit surface already computes — no new closet-
// matching or piece-resolution logic, only a different presentation of it.

export type PiecesGridProps = {
  pieces: LabeledPiece[];
  /** The anchor piece's own uploaded photo (CreateLookInput.uploadedAnchorImage.publicUrl), when the caller has it — omitted elsewhere, where the anchor tile falls back to the same placeholder as any other image-less piece. */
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
  /**
   * Overrides the default tap behavior (open that piece's own detail sheet)
   * with a caller-driven selection — e.g. Tier Detail's "Check recommended
   * pieces," where tapping any piece (anchor included) navigates into the
   * check-piece/selfie flow for that specific item rather than opening its
   * match preview. Mirrors `OutfitPieceListView`'s own `display="card"` /
   * `onPieceSelect` contract, applied to the grid instead of a row list.
   */
  onPieceSelect?: (piece: AnatomyPiece) => void;
  /** A small corner badge shown on every tile when `onPieceSelect` is set (e.g. "camera") — see GarmentTile. */
  trailingIcon?: AppIconName;
};

export function PiecesGrid({
  pieces,
  anchorImageUrl,
  regeneratingMatches,
  matchFeedbackMap,
  onMatchThumbsUp,
  onMatchThumbsDown,
  isDirectWardrobeReference = false,
  onPieceSelect,
  trailingIcon,
}: PiecesGridProps) {
  const { theme } = useTheme();
  const [selectedOwned, setSelectedOwned] = useState<{ suggestion: string; confidencePercent: number } | null>(null);
  const [selectedSuggested, setSelectedSuggested] = useState<AnatomyPiece | null>(null);

  const anatomyPieces = useMemo(
    () => buildAnatomyPieces(pieces, anchorImageUrl, isDirectWardrobeReference),
    [pieces, anchorImageUrl, isDirectWardrobeReference],
  );
  const entirelyOwned = !isDirectWardrobeReference && isEntirelyOwned(anatomyPieces);
  // 3 columns reads better once there are enough pieces that 2 columns would
  // make the section unusually tall (e.g. a layered winter outfit with
  // several accessories) — still generous enough for full garment visibility.
  const columns = anatomyPieces.length > 6 ? 3 : 2;
  const tileBasis = `${100 / columns - 3}%` as DimensionValue;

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

  function handleTilePress(piece: AnatomyPiece) {
    if (onPieceSelect) {
      onPieceSelect(piece);
      return;
    }
    if (piece.isAnchor) return;
    if (piece.isOwned) {
      openMatchPreview(piece);
    } else {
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
              onPress={piece.isAnchor && !onPieceSelect ? undefined : handleTilePress}
              onViewMatch={piece.isOwned ? openMatchPreview : undefined}
              trailingIcon={onPieceSelect ? trailingIcon : undefined}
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
