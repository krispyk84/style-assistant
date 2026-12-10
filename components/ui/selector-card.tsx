import { type ReactNode } from 'react';
import { Image, type ImageSourcePropType, View } from 'react-native';

import { fontFamilies, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';

type SelectorCardProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** Real sketch or thumbnail image. When provided, fills the thumbnail area. */
  image?: ImageSourcePropType;
  /** How the image fits its container. Defaults to 'contain'. Use 'cover' to crop portraits. */
  imageResizeMode?: 'contain' | 'cover';
  /** Custom content rendered inside the thumbnail area when no image is supplied. */
  thumbnailContent?: ReactNode;
  /** Height of the thumbnail area. Defaults to 110. */
  thumbnailHeight?: number;
};

export function SelectorCard({
  label,
  selected,
  onPress,
  image,
  imageResizeMode = 'contain',
  thumbnailContent,
  thumbnailHeight = 110,
}: SelectorCardProps) {
  const { theme } = useTheme();
  const displayLabel = label.replaceAll('-', ' ');
  return (
    // An image-led option tile -- gets the full scale + opacity feedback.
    // `flex: 1` sits on both nodes: the outer Pressable shares its paired
    // row with the neighbouring cell, the inner bordered surface fills it.
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={displayLabel}
      accessibilityState={{ selected }}
      containerStyle={{ flex: 1 }}
      style={{
        backgroundColor: selected ? theme.colors.subtleSurface : theme.colors.surface,
        borderColor: selected ? theme.colors.accent : theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: selected ? 2 : 1,
        flex: 1,
        overflow: 'hidden',
      }}>
      {/* Thumbnail */}
      <View
        style={{
          alignItems: 'center',
          backgroundColor: theme.colors.subtleSurface,
          height: thumbnailHeight,
          justifyContent: 'center',
          overflow: 'hidden',
        }}>
        {image ? (
          <Image source={image} style={{ height: '100%', width: '100%' }} resizeMode={imageResizeMode} />
        ) : (
          thumbnailContent ?? <DefaultPlaceholder label={label} />
        )}
      </View>

      {/* Label */}
      <View style={{ alignItems: 'center', paddingHorizontal: spacing.xs, paddingVertical: spacing.sm }}>
        <AppText
          variant="label"
          style={{
            color: selected ? theme.colors.accent : theme.colors.text,
            textAlign: 'center',
            textTransform: 'capitalize',
          }}>
          {displayLabel}
        </AppText>
      </View>
    </PressableScale>
  );
}

function DefaultPlaceholder({ label }: { label: string }) {
  const { theme } = useTheme();
  // A decorative initial — a 36pt Bold single letter at 0.4 opacity, not
  // text in any role. No role fits it, so it keeps its literal size.
  return (
    <AppText
      style={{
        color: theme.colors.subtleText,
        fontFamily: fontFamilies.bold,
        fontSize: 36,
        opacity: 0.4,
        textTransform: 'uppercase',
      }}>
      {label.charAt(0)}
    </AppText>
  );
}
