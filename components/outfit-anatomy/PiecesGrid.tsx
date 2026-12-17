import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { ClosetItemSheet } from '@/components/closet/closet-item-sheet';
import { AppText } from '@/components/ui/app-text';
import { spacing } from '@/constants/theme';
import type { MatchTier } from '@/lib/closet-match';
import { buildAnatomyPieces, type AnatomyPiece } from '@/lib/outfit-anatomy';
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
  /**
   * Project Rotation Package 5, Workstream A — a wear-confirmation toggle,
   * a different dimension from the ownership/provenance captioning above
   * (never touches or replaces the "In your closet"/"Closet match"/"No
   * closet match" caption, which still renders unchanged beside it). Every
   * piece defaults IN (pre-checked) — the common case is "wore almost
   * everything, one thing changed," so the user only acts on what actually
   * differs. Omit entirely for every non-Rotation call site.
   */
  wearConfirmation?: {
    wornPieceIds: Set<string>;
    onToggleWorn: (pieceKey: string) => void;
  };
};

export function PiecesGrid({
  pieces,
  anchorImageUrl,
  regeneratingMatches,
  matchFeedbackMap,
  onMatchThumbsUp,
  onMatchThumbsDown,
  isDirectWardrobeReference = false,
  wearConfirmation,
}: PiecesGridProps) {
  const [selectedOwned, setSelectedOwned] = useState<{ suggestion: string; confidencePercent: number; isDirectReference: boolean; matchTier: MatchTier | null } | null>(null);
  const [selectedSuggested, setSelectedSuggested] = useState<AnatomyPiece | null>(null);

  const anatomyPieces = useMemo(
    () => buildAnatomyPieces(pieces, anchorImageUrl, isDirectWardrobeReference),
    [pieces, anchorImageUrl, isDirectWardrobeReference],
  );

  // One concise summary instead of a separate "From your wardrobe"
  // row — DESIGN.md's "Editorial Copywriting": say it once, say it
  // concisely, let the per-tile captions carry the rest.
  const matchedCount = anatomyPieces.filter((p) => !p.isAnchor && p.isOwned).length;
  const summary = isDirectWardrobeReference
    ? 'From your wardrobe'
    : matchedCount > 0
      ? `${matchedCount} closet ${matchedCount === 1 ? 'match' : 'matches'}`
      : null;

  // Two columns, always, built as explicit paired rows rather than a
  // flex-wrap + percentage-flexBasis grid — a wrapping row combined with a
  // main-axis `gap` silently overflows once the gap is added on top of two
  // ~48%-wide items, which pushed every tile onto its own row (a real,
  // on-device-reported bug). Two `flex: 1` cells sharing one row with a
  // `gap` between them has no such overflow, and an odd final piece keeps
  // its own half-width grid position (an invisible flex:1 spacer fills the
  // other cell) rather than stretching full-width or needing its own
  // otherwise-empty row.
  const rows: AnatomyPiece[][] = [];
  for (let i = 0; i < anatomyPieces.length; i += 2) {
    rows.push(anatomyPieces.slice(i, i + 2));
  }

  // Derived live from `pieces` (not snapshotted at tap time) so the sheet
  // auto-updates after a rematch, matching OutfitPieceListView's own
  // established pattern.
  const currentOwnedItem = selectedOwned
    ? pieces.find((p) => p.value === selectedOwned.suggestion)?.matchedClosetItem ?? null
    : null;
  const isRematching = selectedOwned ? regeneratingMatches?.has(selectedOwned.suggestion) ?? false : false;

  function openMatchPreview(piece: AnatomyPiece) {
    const original = pieces.find((p) => p.value === piece.name);
    setSelectedOwned({ suggestion: piece.name, confidencePercent: original?.confidencePercent ?? 0, isDirectReference: piece.isDirectReference, matchTier: original?.matchTier ?? null });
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
        {/* Project Swiss ER01: tone="muted" — this line states the real
            closet-match count, not decoration (same AA-contrast reasoning
            as GarmentTile's provenance captions). */}
        <AppText variant="metadata" tone="muted">
          {anatomyPieces.length} {anatomyPieces.length === 1 ? 'piece' : 'pieces'}
          {summary ? ` · ${summary}` : ''}
        </AppText>
      </View>

      <View style={{ gap: spacing.md }}>
        {rows.map((row, rowIndex) => (
          <View key={rowIndex} style={{ flexDirection: 'row', gap: spacing.md }}>
            {row.map((piece) => (
              <View key={piece.key} style={{ flex: 1 }}>
                <GarmentTile
                  piece={piece}
                  onPress={piece.isOwned || !piece.isAnchor ? handleTilePress : undefined}
                  wearConfirmation={
                    wearConfirmation
                      ? { isWorn: wearConfirmation.wornPieceIds.has(piece.key), onToggle: () => wearConfirmation.onToggleWorn(piece.key) }
                      : undefined
                  }
                />
              </View>
            ))}
            {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
          </View>
        ))}
      </View>

      {selectedOwned ? (
        <ClosetItemSheet
          item={currentOwnedItem}
          suggestion={selectedOwned.suggestion}
          isRematching={isRematching}
          isDirectReference={selectedOwned.isDirectReference}
          matchTier={selectedOwned.matchTier}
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
