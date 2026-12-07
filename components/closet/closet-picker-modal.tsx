import { Image } from 'expo-image';
import { useState } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { ClosetItem } from '@/types/closet';

type ClosetPickerModalProps = {
  visible: boolean;
  items: ClosetItem[];
  onSelect: (item: ClosetItem) => void;
  onClose: () => void;
};

/**
 * Bottom-sheet picker for selecting a single closet item.
 * Includes a category filter row and a 3-column image grid.
 * Reused in New Style Brief and the Check Piece flow.
 *
 * Interior migrated in 02C (raw Pressables → PressableScale, raw sizes →
 * roles, hardcoded white → inverseText, literal radii → tokens); the
 * sheet itself was already on BottomSheetModal.
 */
export function ClosetPickerModal({ visible, items, onSelect, onClose }: ClosetPickerModalProps) {
  const { theme } = useTheme();
  const { height: screenHeight } = useWindowDimensions();
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const categories = [...new Set(items.map((i) => i.category))].sort();
  const displayItems = selectedCategory ? items.filter((i) => i.category === selectedCategory) : items;

  const rows: ClosetItem[][] = [];
  for (let i = 0; i < displayItems.length; i += 3) rows.push(displayItems.slice(i, i + 3));

  return (
    <BottomSheetModal visible={visible} onClose={onClose} maxHeight={screenHeight * 0.82}>
      {/* Header — a sheet heading, not a category tag: itemTitle, not eyebrow. */}
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          padding: spacing.lg,
          paddingBottom: spacing.md,
        }}>
        <AppText variant="itemTitle">Select from Closet</AppText>
        <PressableScale
          scaleOnPress={false}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={11}
          onPress={onClose}>
          <AppIcon color={theme.colors.mutedText} name="close" size={22} />
        </PressableScale>
      </View>

      {/* Category filter pills */}
      {categories.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            gap: spacing.xs,
            paddingHorizontal: spacing.lg,
            paddingBottom: spacing.md,
          }}>
          <PressableScale
            onPress={() => setSelectedCategory(null)}
            accessibilityRole="button"
            accessibilityState={{ selected: !selectedCategory }}
            style={[pillStyle(theme), !selectedCategory ? pillActiveStyle(theme) : null]}>
            <AppText variant="label" style={{ color: !selectedCategory ? theme.colors.inverseText : theme.colors.text }}>
              All
            </AppText>
          </PressableScale>
          {categories.map((cat) => (
            <PressableScale
              key={cat}
              onPress={() => setSelectedCategory(cat)}
              accessibilityRole="button"
              accessibilityState={{ selected: selectedCategory === cat }}
              style={[pillStyle(theme), selectedCategory === cat ? pillActiveStyle(theme) : null]}>
              <AppText variant="label" style={{ color: selectedCategory === cat ? theme.colors.inverseText : theme.colors.text }}>
                {cat}
              </AppText>
            </PressableScale>
          ))}
        </ScrollView>
      ) : null}

      {/* Item grid */}
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.sm, padding: spacing.lg }}>
        {rows.map((row, rowIdx) => (
          <View key={rowIdx} style={{ flexDirection: 'row', gap: spacing.sm }}>
            {row.map((item) => (
              <PressableScale
                key={item.id}
                onPress={() => onSelect(item)}
                accessibilityRole="button"
                accessibilityLabel={item.title}
                containerStyle={{ flex: 1 }}
                style={{ gap: spacing.xs }}>
                <View
                  style={{
                    aspectRatio: 3 / 4,
                    backgroundColor: theme.colors.card,
                    borderColor: theme.colors.border,
                    borderRadius: radius.lg,
                    borderWidth: 1,
                    overflow: 'hidden',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  {item.sketchImageUrl ?? item.uploadedImageUrl ? (
                    <Image
                      contentFit="cover"
                      source={{ uri: (item.sketchImageUrl ?? item.uploadedImageUrl)! }}
                      style={{ height: '100%', width: '100%' }}
                    />
                  ) : (
                    <AppIcon color={theme.colors.subtleText} name="shirt" size={22} />
                  )}
                </View>
                <AppText variant="caption" numberOfLines={2} maxFontSizeMultiplier={1.5}>
                  {item.title}
                </AppText>
              </PressableScale>
            ))}
            {row.length < 3
              ? Array.from({ length: 3 - row.length }).map((_, i) => (
                  <View key={`empty-${i}`} style={{ flex: 1 }} />
                ))
              : null}
          </View>
        ))}
      </ScrollView>
    </BottomSheetModal>
  );
}

function pillStyle(theme: ReturnType<typeof useTheme>['theme']) {
  return {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  } as const;
}

function pillActiveStyle(theme: ReturnType<typeof useTheme>['theme']) {
  return {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  } as const;
}
