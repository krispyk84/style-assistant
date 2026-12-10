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
  /**
   * How the category filter is presented. `pills` (default) is the
   * original horizontally-scrolling pill strip — kept unchanged for Trips
   * (`TravelPlannerNewTripScreen`, `TripAnchorsScreen`), unreviewed
   * surfaces. `rows` (Project Swiss Package 03, #54 — opt-in, used by the
   * creation flows) replaces the clipped strip with one disclosure row that
   * opens a restrained, hairline-divided list — full labels that wrap,
   * a count per category and a trailing check on the selected one (the
   * Looks Filter sheet's pattern, extending #24).
   */
  categoryFilter?: 'pills' | 'rows';
  /**
   * Wardrobe-aware generation pass (Dec 2026): when `items` is already
   * scoped to a wardrobe, name it here and supply `onShowAllCloset` to
   * render a visible, explicit escape hatch into the full closet — the
   * already-shipped anchor-outside-wardrobe exception must stay reachable,
   * never silently removed by scoping this picker. Omit both for the
   * unscoped callers (e.g. Check Piece) — no behavior change for them.
   */
  scopedWardrobeName?: string | null;
  onShowAllCloset?: () => void;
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
export function ClosetPickerModal({
  visible,
  items,
  onSelect,
  onClose,
  categoryFilter = 'pills',
  scopedWardrobeName,
  onShowAllCloset,
}: ClosetPickerModalProps) {
  const { theme } = useTheme();
  const { height: screenHeight } = useWindowDimensions();
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [categoryListOpen, setCategoryListOpen] = useState(false);
  const useRows = categoryFilter === 'rows';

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
        <AppText variant="itemTitle">{useRows ? 'Choose from your closet' : 'Select from Closet'}</AppText>
        <PressableScale
          scaleOnPress={false}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={11}
          onPress={onClose}>
          <AppIcon color={theme.colors.mutedText} name="close" size={22} />
        </PressableScale>
      </View>

      {scopedWardrobeName && onShowAllCloset ? (
        <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}>
          <PressableScale scaleOnPress={false} accessibilityRole="button" onPress={onShowAllCloset}>
            <AppText variant="metadata" tone="muted">
              Showing {scopedWardrobeName} only ·{' '}
              <AppText variant="metadata" style={{ color: theme.colors.accent }}>Show all closet items</AppText>
            </AppText>
          </PressableScale>
        </View>
      ) : null}

      {/* Category filter — restrained rows (opt-in, #54) */}
      {useRows && categories.length > 1 ? (
        <CategoryRows
          items={items}
          categories={categories}
          selected={selectedCategory}
          open={categoryListOpen}
          onToggleOpen={() => setCategoryListOpen((v) => !v)}
          onSelect={(category) => {
            setSelectedCategory(category);
            setCategoryListOpen(false);
          }}
        />
      ) : null}

      {/* Category filter pills (default — Trips) */}
      {!useRows && categories.length > 1 ? (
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

      {/* Item grid (hidden while the category list is open, so the list
          never competes with the grid for the sheet's height) */}
      {useRows && categoryListOpen ? null : (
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
      )}
    </BottomSheetModal>
  );
}

// ── Restrained category rows (opt-in `categoryFilter="rows"`) ───────────────

function CategoryRows({
  items,
  categories,
  selected,
  open,
  onToggleOpen,
  onSelect,
}: {
  items: ClosetItem[];
  categories: string[];
  selected: string | null;
  open: boolean;
  onToggleOpen: () => void;
  onSelect: (category: string | null) => void;
}) {
  const { theme } = useTheme();
  const countFor = (category: string | null) => (category ? items.filter((i) => i.category === category).length : items.length);
  const currentLabel = selected ?? 'All';
  const options: { key: string; value: string | null; label: string }[] = [
    { key: '__all__', value: null, label: 'All' },
    ...categories.map((category) => ({ key: category, value: category, label: category })),
  ];

  return (
    <View style={{ paddingBottom: spacing.sm, paddingHorizontal: spacing.lg }}>
      <PressableScale
        scaleOnPress={false}
        accessibilityRole="button"
        accessibilityLabel={`Category, ${currentLabel}`}
        accessibilityState={{ expanded: open }}
        onPress={onToggleOpen}
        style={{
          alignItems: 'center',
          borderBottomColor: theme.colors.border,
          borderBottomWidth: 1,
          flexDirection: 'row',
          gap: spacing.md,
          paddingVertical: spacing.sm,
        }}>
        <AppText variant="label" tone="muted">Category</AppText>
        <AppText variant="label" style={{ flex: 1 }}>{`${currentLabel} · ${countFor(selected)}`}</AppText>
        <AppIcon color={theme.colors.subtleText} name={open ? 'chevron-up' : 'chevron-down'} size={16} />
      </PressableScale>
      {open ? (
        <ScrollView bounces={false} showsVerticalScrollIndicator={false} style={{ maxHeight: 360 }}>
          {options.map((option, index) => {
            const isSelected = option.value === selected;
            return (
              <PressableScale
                key={option.key}
                scaleOnPress={false}
                accessibilityRole="button"
                accessibilityLabel={option.label}
                accessibilityState={{ selected: isSelected }}
                onPress={() => onSelect(option.value)}
                style={{
                  alignItems: 'center',
                  borderTopColor: theme.colors.border,
                  borderTopWidth: index === 0 ? 0 : 1,
                  flexDirection: 'row',
                  gap: spacing.md,
                  paddingVertical: spacing.sm,
                }}>
                <AppText variant="label" style={isSelected ? { flex: 1 } : { color: theme.colors.mutedText, flex: 1 }}>
                  {option.label}
                </AppText>
                <AppText variant="metadata" tone="muted">{countFor(option.value)}</AppText>
                <View style={{ alignItems: 'flex-end', width: 18 }}>
                  {isSelected ? <AppIcon name="check" size={18} color={theme.colors.text} /> : null}
                </View>
              </PressableScale>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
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
