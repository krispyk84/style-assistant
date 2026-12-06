import { Image } from 'expo-image';
import { Pressable, View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { resolveOutfitColorHex } from '@/lib/outfit-color-swatch';
import type { AnatomyPiece } from '@/lib/outfit-anatomy';
import { GarmentCategoryIllustration } from './GarmentCategoryIllustration';

// ── A single tile in "The pieces." grid ──────────────────────────────────────
//
// DESIGN.md's "The Anatomy of a Look" section. Always `contentFit="contain"`
// on a neutral canvas — a garment's full silhouette (handles, soles,
// sleeves) is never cropped to fill the tile, the same containment
// discipline established for the item detail sheet. A missing image
// renders a restrained placeholder glyph, never a fabricated picture.
//
// Two independent tap targets, mirroring OutfitPieceListView's own
// established row contract (a whole-row press distinct from its nested
// match checkmark) rather than inventing a new one: the whole tile
// (`onPress`) and, only for an owned piece, a small checkmark badge
// (`onViewMatch`) that always opens the match-preview + rematch-thumbs
// sheet regardless of what the tile's own main press does. This is what
// lets a caller-driven selection context (Tier Detail's "Check recommended
// pieces," via `PiecesGrid`'s `onPieceSelect`) repurpose the main tap for
// its own navigation without losing the ability to rate a match.

type Props = {
  piece: AnatomyPiece;
  /** Normally only invoked for a real owned or suggested piece (never the anchor) — opens that piece's own detail sheet. In a caller-driven selection context (`PiecesGrid`'s `onPieceSelect`, e.g. Check-a-piece), this fires for every tile, anchor included. */
  onPress?: (piece: AnatomyPiece) => void;
  /** Opens the match-preview/rematch-thumbs sheet specifically — rendered as its own small checkmark badge when the piece is owned, independent of `onPress`. */
  onViewMatch?: (piece: AnatomyPiece) => void;
  /** A small corner badge on the image (e.g. "camera" for Check-a-piece's "tap to check this piece against a selfie") — purely decorative context, not its own separate tap target. */
  trailingIcon?: AppIconName;
};

export function GarmentTile({ piece, onPress, onViewMatch, trailingIcon }: Props) {
  const { theme } = useTheme();
  const swatchHex = resolveOutfitColorHex(piece.colorName);
  const showViewMatchBadge = piece.isOwned && Boolean(onViewMatch);

  const content = (
    <View style={{ gap: spacing.xs }}>
      <View
        style={{
          alignItems: 'center',
          aspectRatio: 3 / 4,
          backgroundColor: theme.colors.card,
          borderRadius: radius.md,
          justifyContent: 'center',
          overflow: 'hidden',
        }}>
        {piece.imageUrl ? (
          <Image
            source={{ uri: piece.imageUrl }}
            contentFit="contain"
            style={{ height: '100%', width: '100%' }}
            transition={220}
            accessibilityLabel={piece.name}
          />
        ) : (
          <GarmentCategoryIllustration category={piece.illustrationKey} color={theme.colors.subtleText} size={52} />
        )}
        {showViewMatchBadge ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`You own a similar piece: ${piece.name}. Tap to view and rate the match.`}
            hitSlop={8}
            onPress={(e) => {
              e.stopPropagation();
              onViewMatch!(piece);
            }}
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.card,
              borderRadius: 999,
              height: 24,
              justifyContent: 'center',
              left: spacing.xs,
              position: 'absolute',
              top: spacing.xs,
              width: 24,
            }}>
            <AppIcon name="check-circle" color={theme.colors.accent} size={15} />
          </Pressable>
        ) : null}
        {trailingIcon ? (
          <View
            style={{
              alignItems: 'center',
              backgroundColor: 'rgba(0,0,0,0.45)',
              borderRadius: 999,
              bottom: spacing.xs,
              height: 26,
              justifyContent: 'center',
              position: 'absolute',
              right: spacing.xs,
              width: 26,
            }}>
            <AppIcon name={trailingIcon} color="#FFFFFF" size={13} />
          </View>
        ) : null}
      </View>
      <View style={{ gap: 2 }}>
        {piece.isAnchor ? (
          <AppText variant="eyebrow" style={{ color: theme.colors.brandAccent, letterSpacing: 1 }}>
            Starting piece
          </AppText>
        ) : null}
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs }}>
          {swatchHex ? (
            <View style={{ backgroundColor: swatchHex, borderColor: theme.colors.border, borderRadius: 3, borderWidth: 1, height: 10, width: 10 }} />
          ) : null}
          <AppText numberOfLines={1} style={{ flex: 1, fontFamily: theme.fonts.sansMedium, fontSize: 13, fontWeight: '600' }}>
            {piece.name}
          </AppText>
        </View>
        {piece.brand ? (
          <AppText tone="subtle" numberOfLines={1} style={{ fontSize: 11 }}>
            {piece.brand}
          </AppText>
        ) : null}
        <AppText tone="subtle" style={{ fontSize: 11 }}>
          {provenanceCaption(piece)}
        </AppText>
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
      accessibilityLabel={`${piece.name}${piece.brand ? `, ${piece.brand}` : ''}. ${provenanceCaption(piece) ?? ''} Tap for details.`}>
      {content}
    </PressableScale>
  );
}

/**
 * The one short, honest line distinguishing how this piece relates to the
 * wardrobe — a direct reference, a fuzzy AI closet-match, or no match at
 * all. Deliberately a single textual indicator (never color alone), and
 * deliberately not the anchor's own "Starting piece" eyebrow above it —
 * garment role and ownership are different dimensions and can co-occur
 * (see DESIGN.md's "Garment provenance" subsection).
 */
function provenanceCaption(piece: AnatomyPiece): string | null {
  if (piece.isOwned) {
    return piece.isDirectReference ? 'In your closet' : 'Best closet match';
  }
  return 'No closet match';
}
