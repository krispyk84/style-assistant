import { Image } from 'expo-image';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

export type OutfitThumbnailItem = {
  id: string;
  title: string;
  imageUrl?: string | null;
  /** Small category label (e.g. "Footwear") shown under the thumbnail instead of the item's full name, when known. */
  label?: string;
};

type OutfitItemThumbnailRowProps = {
  items: OutfitThumbnailItem[];
  selectedItemIds?: string[];
  onToggleSelect?: (itemId: string) => void;
};

/**
 * The tappable piece-thumbnail row shared by every outfit card style — real
 * photo/sketch when available, a placeholder icon otherwise. Extracted from
 * ClosetOutfitCard so look results, tier detail, and trip days can all use
 * the same visual language.
 */
export function OutfitItemThumbnailRow({ items, selectedItemIds, onToggleSelect }: OutfitItemThumbnailRowProps) {
  const { theme } = useTheme();

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
      {items.map((item) => {
        const isSelected = !!selectedItemIds?.includes(item.id);
        const thumbnail = (
          <>
            <View
              style={{
                backgroundColor: theme.colors.card,
                borderColor: isSelected ? theme.colors.accent : 'transparent',
                borderRadius: radius.lg,
                borderWidth: 2,
                height: 72,
                overflow: 'hidden',
                width: 72,
              }}>
              {item.imageUrl ? (
                <Image contentFit="cover" source={{ uri: item.imageUrl }} style={{ height: '100%', width: '100%' }} />
              ) : (
                <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
                  <AppIcon color={theme.colors.subtleText} name="closet" size={20} />
                </View>
              )}
              {isSelected ? (
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: theme.colors.accent,
                    borderRadius: radius.pill,
                    height: 20,
                    justifyContent: 'center',
                    position: 'absolute',
                    right: 4,
                    top: 4,
                    width: 20,
                  }}>
                  <AppIcon color={theme.colors.inverseText} name="check-circle" size={14} />
                </View>
              ) : null}
            </View>
            <AppText
              tone="subtle"
              numberOfLines={1}
              style={{
                fontSize: 9,
                letterSpacing: 0.4,
                marginTop: 2,
                textAlign: 'center',
                textTransform: item.label ? 'uppercase' : 'none',
                width: 72,
              }}>
              {item.label ?? item.title}
            </AppText>
          </>
        );

        if (!onToggleSelect) {
          return (
            <View key={item.id} style={{ alignItems: 'center', width: 72 }}>
              {thumbnail}
            </View>
          );
        }

        return (
          <PressableScale key={item.id} onPress={() => onToggleSelect(item.id)} style={{ alignItems: 'center', width: 72 }}>
            {thumbnail}
          </PressableScale>
        );
      })}
    </View>
  );
}
