import { ScrollView, View, useWindowDimensions } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { CategoryEntry } from '@/app/(app)/closet-grid-utils';

// ── Props ─────────────────────────────────────────────────────────────────────

export type CategoryFilterModalProps = {
  visible: boolean;
  categories: CategoryEntry[];
  selected: string | null;
  onSelect: (category: string | null) => void;
  onClose: () => void;
  /** Fires after the sheet's exit animation has finished — the Closet uses it to restore the gallery's scroll position when the sheet closed without a change (#33). */
  onDismissed?: () => void;
};

// ── Modal ─────────────────────────────────────────────────────────────────────

// No programmatic scroll on open (Project Swiss Package 01 / finding #37a).
// The list used to auto-scroll the selected category to the top of the
// viewport every time the sheet opened, which pushed "All Items" — the
// reset action — off-screen above it, so clearing a filter meant scrolling
// back up past the selection first. The sheet's children unmount after
// each exit, so the list now always opens at the top with "All Items"
// visible; the active category is still marked in place, and the Closet's
// own count line ("12 of 274 · Blazer") names it behind the sheet.
export function CategoryFilterModal({ visible, categories, selected, onSelect, onClose, onDismissed }: CategoryFilterModalProps) {
  const { theme } = useTheme();
  const { height: screenHeight } = useWindowDimensions();
  const filterRowStyle = {
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
    minHeight: 54,
    paddingHorizontal: spacing.lg,
  } as const;
  const filterRowActiveStyle = { borderColor: theme.colors.accent } as const;

  return (
    <BottomSheetModal visible={visible} onClose={onClose} onDismissed={onDismissed} maxHeight="90%">
      {/* Fixed header */}
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.sm }}>
        <AppText variant="eyebrow" tone="muted">
          Filter by Category
        </AppText>
      </View>

      {/* Scrollable category list — capped so it never overflows the screen */}
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{ maxHeight: screenHeight * 0.52 }}
        contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}>
        <PressableScale
          onPress={() => onSelect(null)}
          style={[filterRowStyle, !selected ? filterRowActiveStyle : null]}>
          <AppText variant="itemTitle" style={!selected ? { color: theme.colors.accent } : undefined}>All Items</AppText>
          <AppText tone="muted">{categories.reduce((sum, c) => sum + c.count, 0)}</AppText>
        </PressableScale>

        {categories.map((cat) => (
          <PressableScale
            key={cat.label}
            onPress={() => onSelect(cat.label)}
            style={[filterRowStyle, selected === cat.label ? filterRowActiveStyle : null]}>
            <AppText variant="itemTitle" style={selected === cat.label ? { color: theme.colors.accent } : undefined}>
              {cat.label}
            </AppText>
            <AppText tone="muted">{cat.count}</AppText>
          </PressableScale>
        ))}
      </ScrollView>

      {/* Fixed footer */}
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.lg }}>
        <PrimaryButton label="Cancel" onPress={onClose} variant="secondary" />
      </View>
    </BottomSheetModal>
  );
}
