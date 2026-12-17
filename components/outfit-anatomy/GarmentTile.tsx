import { Image } from 'expo-image';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { motion, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { illustrationCanvasShare } from '@/lib/garment-illustration';
import { describeAvailabilityCaption, type AnatomyPiece } from '@/lib/outfit-anatomy';
import { GarmentCategoryIllustration } from './GarmentCategoryIllustration';

// ── A single tile in "The pieces." grid ──────────────────────────────────────
//
// DESIGN.md's "The Anatomy of a Look" section. Always `contentFit="contain"`
// on a neutral canvas — a garment's full silhouette (handles, soles,
// sleeves) is never cropped to fill the tile, the same containment
// discipline established for the item detail sheet. A missing photo falls
// back to a monochrome category illustration, sized to fill roughly
// 60% of the canvas (not a tiny floating icon) — never a fabricated photo.
//
// One tap target per tile, not two: an owned piece (direct reference,
// closet match, or a closet-sourced anchor) opens its match-preview sheet
// directly; a suggested piece opens SuggestedPieceSheet. The earlier
// checkmark-badge/camera-overlay dual-affordance design existed only to
// serve Tier Detail's since-removed individual garment-verification flow
// ("Check recommended pieces") — with that workflow gone, a single press
// per tile is simpler and correct.

type Props = {
  piece: AnatomyPiece;
  /** Opens the piece's own detail sheet (match-preview for an owned piece, SuggestedPieceSheet otherwise) — omitted entirely for an unmatched anchor, which has nothing to show. */
  onPress?: (piece: AnatomyPiece) => void;
  /** Project Rotation Package 5, Workstream A — see PiecesGrid's own comment. Omitted entirely outside the wear-confirmation checklist. */
  wearConfirmation?: { isWorn: boolean; onToggle: () => void };
};

export function GarmentTile({ piece, onPress, wearConfirmation }: Props) {
  const { theme } = useTheme();
  const availabilityCaption = describeAvailabilityCaption(piece.availabilityState);

  const content = (
    <View style={{ gap: spacing.xs }}>
      <View
        style={{
          alignItems: 'center',
          aspectRatio: 3 / 4,
          backgroundColor: piece.imageUrl ? theme.colors.card : theme.colors.subtleSurface,
          borderRadius: radius.md,
          justifyContent: 'center',
          overflow: 'hidden',
        }}>
        {piece.imageUrl ? (
          <Image
            source={{ uri: piece.imageUrl }}
            contentFit="contain"
            style={{ height: '100%', width: '100%' }}
            transition={motion.duration.crossfade}
            accessibilityLabel={piece.name}
          />
        ) : (
          // An editorial placeholder, not a floating navigation icon: sized
          // to a generous but not dominant share of the same canvas a real
          // photo would fill, on a visibly distinct neutral-grey ground
          // (DESIGN.md's "Closet-first garment imagery").
          // Package 04 (#19): small accessories take a smaller share of the
          // same canvas (lib/garment-illustration.ts's
          // illustrationCanvasShare) so they never read as an oversized icon.
          <View testID="garment-tile-illustration" style={{ width: `${Math.round(illustrationCanvasShare(piece.illustrationKey) * 100)}%`, aspectRatio: 1 }}>
            <GarmentCategoryIllustration category={piece.illustrationKey} color={theme.colors.subtleText} />
          </View>
        )}
      </View>
      <View style={{ gap: 2 }}>
        {piece.isAnchor ? (
          <AppText variant="caption" style={{ color: theme.colors.brandAccent }}>
            Starting piece
          </AppText>
        ) : null}
        <View style={{ alignItems: 'flex-start', flexDirection: 'row', gap: spacing.xs, justifyContent: 'space-between' }}>
          <AppText variant="label" numberOfLines={2} style={{ flex: 1 }}>
            {piece.displayName}
          </AppText>
          {wearConfirmation ? (
            <PressableScale
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={wearConfirmation.isWorn ? `Worn — tap to mark as not worn` : `Not worn — tap to mark as worn`}
              onPress={(event) => {
                event.stopPropagation();
                wearConfirmation.onToggle();
              }}>
              <AppIcon name={wearConfirmation.isWorn ? 'check-circle' : 'circle'} size={18} color={wearConfirmation.isWorn ? theme.colors.text : theme.colors.subtleText} />
            </PressableScale>
          ) : null}
        </View>
        {/* Brand and provenance share one line ("Lindbergh · Closet match")
            rather than two stacked captions — the same information, more
            concisely presented (DESIGN.md's "Garment provenance"). No color
            swatch here — the garment's leading color word already names it,
            and the image shows it directly. */}
        {/* Project Swiss ER01: tone="muted", not "subtle" — this caption
            carries real information (ownership/match-source), and
            subtleText's contrast doesn't clear WCAG AA at this size
            (DESIGN.md's Accessibility section: the AA floor applies to real
            information, not decoration). */}
        <AppText variant="caption" tone="muted" numberOfLines={1}>
          {[piece.brand, provenanceCaption(piece)].filter(Boolean).join(' · ')}
        </AppText>
        {/* Project Rotation Package 7A — a deliberately separate line, never
            folded into the ownership/match-source caption above (CLAUDE.md:
            these are independent, textually-distinct dimensions). Shown
            only when there's something actionable to say — see
            describeAvailabilityCaption's own comment. tone="muted" for the
            same ER01 reason as the caption above. */}
        {availabilityCaption ? (
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {availabilityCaption}
          </AppText>
        ) : null}
      </View>
    </View>
  );

  if (!onPress) {
    return <View style={{ flex: 1 }}>{content}</View>;
  }

  return (
    <PressableScale
      style={{ flex: 1 }}
      onPress={() => onPress(piece)}
      accessibilityRole="button"
      accessibilityLabel={`${piece.name}${piece.brand ? `, ${piece.brand}` : ''}. ${provenanceCaption(piece) ?? ''}${availabilityCaption ? ` ${availabilityCaption}.` : ''} Tap for details.`}>
      {content}
    </PressableScale>
  );
}

/**
 * The one short, honest line distinguishing how this piece relates to the
 * wardrobe — a direct reference, a tiered fuzzy closet-match, or no match
 * at all. Deliberately a single textual indicator (never color alone), and
 * deliberately not the anchor's own "Starting piece" eyebrow above it —
 * garment role and ownership are different dimensions and can co-occur
 * (see DESIGN.md's "Garment provenance" subsection). The tier is
 * gate-based, never a score band: a high-scoring wrong garment (chukka →
 * Chelsea) never earns "Exact match".
 */
function provenanceCaption(piece: AnatomyPiece): string | null {
  if (piece.isOwned) {
    if (piece.isDirectReference) return 'In your closet';
    if (piece.matchTier === 'exact') return 'Exact match';
    if (piece.matchTier === 'close') return 'Close match';
    if (piece.matchTier === 'alternative') return 'Alternative';
    return 'Closet match';
  }
  return 'No closet match';
}
