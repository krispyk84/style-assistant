import { Image, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { SelectedAnchor } from '@/app/trip-anchors-types';

type AnchorChipProps = {
  anchor: SelectedAnchor;
  onRemove: () => void;
};

export function AnchorChip({ anchor, onRemove }: AnchorChipProps) {
  const { theme } = useTheme();
  const imageUri = anchor.closetItemImageUrl ?? anchor.localImageUri ?? anchor.imageUrl;

  return (
    <View style={{
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
      borderRadius: radius.lg,
      borderWidth: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.sm,
    }}>
      {imageUri ? (
        <Image
          source={{ uri: imageUri }}
          style={{ width: 40, height: 40, borderRadius: radius.md, backgroundColor: theme.colors.subtleSurface }}
          resizeMode="cover"
        />
      ) : (
        <View style={{
          width: 40, height: 40, borderRadius: radius.md,
          backgroundColor: theme.colors.subtleSurface,
          alignItems: 'center', justifyContent: 'center',
        }}>
          <AppIcon name="shirt" color={theme.colors.subtleText} size={18} />
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="label" numberOfLines={1}>
          {anchor.label}
        </AppText>
        <AppText variant="metadata" tone="muted">
          {anchor.source === 'closet' ? 'Selected from closet'
           : anchor.source === 'ai_suggested' ? 'Suggested by Vesture'
           : anchor.source === 'camera' ? 'Captured with camera'
           : 'Uploaded from library'} · {anchor.category}
        </AppText>
      </View>
      {/* 14pt glyph + 4pt padding + 12pt hitSlop = a 46pt target (44pt floor) without changing the row's layout. */}
      <PressableScale
        accessibilityLabel={`Remove ${anchor.label}`}
        accessibilityRole="button"
        onPress={onRemove}
        hitSlop={12}
        style={{ padding: 4 }}>
        <AppIcon name="close" color={theme.colors.subtleText} size={14} />
      </PressableScale>
    </View>
  );
}
