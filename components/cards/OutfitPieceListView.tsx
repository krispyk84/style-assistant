import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { ClosetItemSheet } from '@/components/closet/closet-item-sheet';
import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import {
  TRIP_OUTFIT_GROUP_LABELS,
  TRIP_OUTFIT_GROUP_ORDER,
  type LabeledPiece,
  type TripItemCategory,
} from '@/lib/outfit-piece-display';
import { resolveOutfitColorHex } from '@/lib/outfit-color-swatch';

// ── Props ─────────────────────────────────────────────────────────────────────

export type OutfitPieceListViewProps = {
  pieces: LabeledPiece[];
  display: 'labeled' | 'grouped' | 'card';
  /** Group iteration order for `display='grouped'`. */
  groupOrder?: readonly TripItemCategory[];
  /** Group display labels for `display='grouped'`. */
  groupLabels?: Record<TripItemCategory, string>;
  /** Suggestions currently being rematched — shows a loading indicator on that piece row. */
  regeneratingMatches?: Set<string>;
  /** Persisted per-suggestion feedback. Drives the thumbs UI when the sheet opens. */
  matchFeedbackMap?: Record<string, 'up' | 'down' | null>;
  /** Optional thumbs handlers. When omitted, the sheet renders view-only. */
  onMatchThumbsUp?: (suggestion: string, matchedItemId: string) => void;
  onMatchThumbsDown?: (suggestion: string, matchedItemId: string) => void;
  /** For `display='card'`: whole-row press handler (e.g. navigate to a check-piece flow). */
  onPieceSelect?: (piece: LabeledPiece) => void;
  /** For `display='card'`: optional decorative icon at the row's trailing edge. */
  trailingIcon?: AppIconName;
  /**
   * When every piece is already guaranteed a real owned item (closet-only
   * generation), the "you already own this" checkmarks and hint are
   * redundant by construction — hide them.
   */
  hideOwnershipIndicators?: boolean;
};

type SelectedMatch = { suggestion: string; confidencePercent: number };

// ── View ──────────────────────────────────────────────────────────────────────

export function OutfitPieceListView({
  pieces,
  display,
  groupOrder = TRIP_OUTFIT_GROUP_ORDER,
  groupLabels = TRIP_OUTFIT_GROUP_LABELS,
  regeneratingMatches,
  matchFeedbackMap,
  onMatchThumbsUp,
  onMatchThumbsDown,
  onPieceSelect,
  trailingIcon,
  hideOwnershipIndicators = false,
}: OutfitPieceListViewProps) {
  const [selected, setSelected] = useState<SelectedMatch | null>(null);

  // Derive the current matched item live from `pieces` so the sheet auto-updates after rematch.
  const currentItem = selected
    ? pieces.find((p) => p.value === selected.suggestion)?.matchedClosetItem ?? null
    : null;
  const isRematching = selected ? regeneratingMatches?.has(selected.suggestion) ?? false : false;

  function openSheet(suggestion: string, confidencePercent: number) {
    setSelected({ suggestion, confidencePercent });
  }

  return (
    <>
      {display === 'labeled' ? (
        <LabeledList pieces={pieces} regeneratingMatches={regeneratingMatches} onPiecePress={openSheet} hideOwnershipIndicators={hideOwnershipIndicators} />
      ) : display === 'grouped' ? (
        <GroupedList
          pieces={pieces}
          groupOrder={groupOrder}
          groupLabels={groupLabels}
          regeneratingMatches={regeneratingMatches}
          onPiecePress={openSheet}
          hideOwnershipIndicators={hideOwnershipIndicators}
        />
      ) : (
        <CardList
          pieces={pieces}
          regeneratingMatches={regeneratingMatches}
          onPiecePress={openSheet}
          onPieceSelect={onPieceSelect}
          trailingIcon={trailingIcon}
          hideOwnershipIndicators={hideOwnershipIndicators}
        />
      )}

      {selected ? (
        <ClosetItemSheet
          item={currentItem}
          suggestion={selected.suggestion}
          isRematching={isRematching}
          thumbsFeedback={matchFeedbackMap?.[selected.suggestion] ?? null}
          confidencePercent={selected.confidencePercent}
          onThumbsUp={
            onMatchThumbsUp && currentItem
              ? () => onMatchThumbsUp(selected.suggestion, currentItem.id)
              : undefined
          }
          onThumbsDown={
            onMatchThumbsDown && currentItem
              ? () => onMatchThumbsDown(selected.suggestion, currentItem.id)
              : undefined
          }
          onClose={() => setSelected(null)}
        />
      ) : null}
    </>
  );
}

// ── Shared "you already own" hint ─────────────────────────────────────────────

function OwnedHint({ visible }: { visible: boolean }) {
  const { theme } = useTheme();
  if (!visible) return null;
  return (
    <View
      style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs, paddingBottom: spacing.xs }}>
      <AppIcon color={theme.colors.accent} name="check-circle" size={13} />
      <AppText tone="muted" style={{ fontSize: 12 }}>
        You already own a similar piece
      </AppText>
    </View>
  );
}

// ── Color swatch (labeled mode only) ───────────────────────────────────────────

/**
 * Small square swatch shown beside a suggested item's name, in "The Look"
 * only — never beside the category label. A consistent border keeps light
 * colors (white/ivory/cream) visible against the card's own light surface,
 * matching every other swatch rather than special-casing light colors.
 */
function ColorSwatch({ hex }: { hex: string }) {
  const { theme } = useTheme();
  return (
    <View
      style={{
        backgroundColor: hex,
        borderColor: theme.colors.border,
        borderRadius: 4,
        borderWidth: 1,
        height: 16,
        marginTop: 3,
        width: 16,
      }}
    />
  );
}

// ── Labeled mode ──────────────────────────────────────────────────────────────

type ListChildProps = {
  pieces: LabeledPiece[];
  regeneratingMatches?: Set<string>;
  onPiecePress: (suggestion: string, confidencePercent: number) => void;
  hideOwnershipIndicators?: boolean;
};

function LabeledList({ pieces, regeneratingMatches, onPiecePress, hideOwnershipIndicators }: ListChildProps) {
  const { theme } = useTheme();
  const hasAnyMatch = pieces.some((p) => !p.isAnchor && p.matchedClosetItem !== null);

  return (
    <View style={{ gap: spacing.md }}>
      <OwnedHint visible={hasAnyMatch && !hideOwnershipIndicators} />

      {pieces.map((piece) => {
        const isRematching = (!piece.isAnchor && regeneratingMatches?.has(piece.value)) ?? false;
        const swatchHex = resolveOutfitColorHex(piece.colorName);
        return (
          <View key={`${piece.label}-${piece.value}`} style={{ gap: spacing.xs }}>
            {/* Match checkmark sits next to the category label — short and
                fixed-width, so it always stays on the same line, unlike the
                (often long, wrapping) piece description. */}
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs }}>
              <AppText variant="sectionTitle">{piece.label}</AppText>
              {hideOwnershipIndicators ? null : !piece.isAnchor && isRematching ? (
                <ActivityIndicator color={theme.colors.accent} size="small" />
              ) : !piece.isAnchor && piece.matchedClosetItem ? (
                <Pressable
                  accessibilityLabel={`You own a similar piece: ${piece.matchedClosetItem.title}. Tap to view and rate.`}
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => onPiecePress(piece.value, piece.confidencePercent)}>
                  <AppIcon color={theme.colors.accent} name="check-circle" size={16} />
                </Pressable>
              ) : null}
            </View>
            {/* Swatch sits beside the item NAME, never the category label
                above — aligned to the first line via ColorSwatch's own
                marginTop, so a long wrapping name doesn't push it down. */}
            <View style={{ flexDirection: 'row', gap: spacing.xs }}>
              {swatchHex ? <ColorSwatch hex={swatchHex} /> : null}
              <AppText tone="muted" style={{ flex: 1 }}>{piece.value}</AppText>
            </View>
          </View>
        );
      })}
    </View>
  );
}

// ── Grouped mode ──────────────────────────────────────────────────────────────

type GroupedListProps = ListChildProps & {
  groupOrder: readonly TripItemCategory[];
  groupLabels: Record<TripItemCategory, string>;
};

function GroupedList({ pieces, groupOrder, groupLabels, regeneratingMatches, onPiecePress, hideOwnershipIndicators }: GroupedListProps) {
  const { theme } = useTheme();

  return (
    <View style={{ gap: spacing.sm }}>
      {groupOrder.map((category) => {
        const groupPieces = pieces.filter((p) => p.category === category);
        if (!groupPieces.length) return null;
        return (
          <View key={category}>
            <AppText
              style={{
                color: theme.colors.mutedText,
                fontFamily: theme.fonts.sansMedium, fontWeight: '600',
                fontSize: 10,
                letterSpacing: 1.2,
                marginBottom: 4,
                textTransform: 'uppercase',
              }}>
              {groupLabels[category]}
            </AppText>
            {groupPieces.map((piece) => {
              const isRematching = regeneratingMatches?.has(piece.value) ?? false;
              return (
                <View
                  key={piece.value}
                  style={{ alignItems: 'flex-start', flexDirection: 'row', gap: spacing.xs }}>
                  <AppText style={{ color: theme.colors.accent, fontSize: 13, lineHeight: 20 }}>·</AppText>
                  <AppText style={{ flex: 1, fontSize: 13, lineHeight: 20 }}>{piece.value}</AppText>
                  {hideOwnershipIndicators ? null : isRematching ? (
                    <ActivityIndicator color={theme.colors.accent} size="small" style={{ marginTop: 3 }} />
                  ) : piece.matchedClosetItem ? (
                    <Pressable
                      accessibilityLabel={`You own a similar piece: ${piece.matchedClosetItem.title}. Tap to view.`}
                      accessibilityRole="button"
                      hitSlop={8}
                      onPress={() => onPiecePress(piece.value, piece.confidencePercent)}
                      style={{ marginTop: 3 }}>
                      <AppIcon color={theme.colors.accent} name="check-circle" size={13} />
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
          </View>
        );
      })}
    </View>
  );
}

// ── Card mode ─────────────────────────────────────────────────────────────────

type CardListProps = ListChildProps & {
  onPieceSelect?: (piece: LabeledPiece) => void;
  trailingIcon?: AppIconName;
};

function CardList({ pieces, regeneratingMatches, onPiecePress, onPieceSelect, trailingIcon, hideOwnershipIndicators }: CardListProps) {
  const { theme } = useTheme();
  const hasAnyMatch = pieces.some((p) => !p.isAnchor && p.matchedClosetItem !== null);

  const rowStyle = {
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
    borderRadius: 22,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  } as const;

  return (
    <View style={{ gap: spacing.md }}>
      <OwnedHint visible={hasAnyMatch && !hideOwnershipIndicators} />

      {pieces.map((piece) => {
        const isRematching = (!piece.isAnchor && regeneratingMatches?.has(piece.value)) ?? false;
        return (
          <Pressable
            key={`${piece.label}-${piece.value}`}
            style={rowStyle}
            onPress={onPieceSelect ? () => onPieceSelect(piece) : undefined}>
            <View style={{ flex: 1, gap: spacing.xs }}>
              <AppText variant="sectionTitle">{piece.label}</AppText>
              <AppText tone="muted">{piece.value}</AppText>
            </View>
            {hideOwnershipIndicators ? null : !piece.isAnchor && isRematching ? (
              <ActivityIndicator color={theme.colors.accent} size="small" />
            ) : !piece.isAnchor && piece.matchedClosetItem ? (
              <Pressable
                accessibilityLabel={`You own a similar piece: ${piece.matchedClosetItem.title}. Tap to view and rate.`}
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => onPiecePress(piece.value, piece.confidencePercent)}
                style={{ paddingTop: 2 }}>
                <AppIcon color={theme.colors.accent} name="check-circle" size={22} />
              </Pressable>
            ) : null}
            {trailingIcon ? <AppIcon color={theme.colors.text} name={trailingIcon} size={22} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}
