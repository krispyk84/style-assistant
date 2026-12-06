import { Image } from 'expo-image';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { resolveOutfitColorHex } from '@/lib/outfit-color-swatch';
import type { AnatomyPiece } from '@/lib/outfit-anatomy';

// ── A single tile in "The pieces." grid ──────────────────────────────────────
//
// DESIGN.md's "The Anatomy of a Look" section. Always `contentFit="contain"`
// on a neutral canvas — a garment's full silhouette (handles, soles,
// sleeves) is never cropped to fill the tile, the same containment
// discipline established for the item detail sheet. A missing image
// renders a restrained placeholder glyph, never a fabricated picture.

type Props = {
  piece: AnatomyPiece;
  /** Only ever invoked for a real owned piece (isOwned) or a genuine suggested piece — an anchor tile has neither, so it's never pressable. */
  onPress?: (piece: AnatomyPiece) => void;
};

export function GarmentTile({ piece, onPress }: Props) {
  const { theme } = useTheme();
  const swatchHex = resolveOutfitColorHex(piece.colorName);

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
          <AppIcon name="shirt" color={theme.colors.subtleText} size={26} />
        )}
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
        {!piece.isAnchor && !piece.isOwned ? (
          <AppText tone="subtle" style={{ fontSize: 11 }}>
            Suggested piece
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
      accessibilityLabel={`${piece.name}${piece.brand ? `, ${piece.brand}` : ''}. ${piece.isOwned ? 'In your closet.' : 'Suggested piece, not in your closet.'} Tap for details.`}>
      {content}
    </PressableScale>
  );
}
