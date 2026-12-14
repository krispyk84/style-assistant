import { ScrollView, View, useWindowDimensions } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { pluralizeCategoryLabel } from '@/lib/category-display';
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

// Restrained selection rows (Project Swiss Package 05 — #24). The sheet used
// to render every category as an enormous outlined capsule — a previous
// Vesture dialect next to the View options sheet. It now uses the same
// plain hairline-divided rows as the Looks Filter sheet (DNT-R6's reference
// pattern) and Package 03's opt-in `categoryFilter="rows"` in the closet
// picker: label left, count right, a discreet checkmark on the selection.
// Labels are pluralized for display only ("Bag" → "Bags", #28); the value
// handed to `onSelect` is always the stored category string, so filtering
// semantics are unchanged. Dismissal is the sheet's own (backdrop, drag,
// back) — choosing a row applies and closes, so no separate Cancel button.
//
// No programmatic scroll on open (Project Swiss Package 01 / finding #37a).
// The list used to auto-scroll the selected category to the top of the
// viewport every time the sheet opened, which pushed "All items" — the
// reset action — off-screen above it. The sheet's children unmount after
// each exit, so the list always opens at the top with "All items"
// visible; the active category is still marked in place, and the Closet's
// own count line ("12 of 274 · Blazers") names it behind the sheet.
export function CategoryFilterModal({ visible, categories, selected, onSelect, onClose, onDismissed }: CategoryFilterModalProps) {
  const { height: screenHeight } = useWindowDimensions();
  const total = categories.reduce((sum, c) => sum + c.count, 0);
  const options: { key: string; value: string | null; label: string; count: number }[] = [
    { key: '__all__', value: null, label: 'All items', count: total },
    ...categories.map((cat) => ({ key: cat.label, value: cat.label, label: pluralizeCategoryLabel(cat.label), count: cat.count })),
  ];

  return (
    <BottomSheetModal visible={visible} onClose={onClose} onDismissed={onDismissed} maxHeight="90%" accessibilityLabel="Filter by category">
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.sm }}>
        <AppText variant="itemTitle">Category</AppText>
      </View>

      {/* Scrollable category list — capped so it never overflows the screen;
          every category stays reachable by scrolling, including off-viewport
          ones. */}
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{ maxHeight: screenHeight * 0.6 }}
        contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.xl }}>
        {options.map((option, index) => (
          <CategoryOptionRow
            key={option.key}
            label={option.label}
            count={option.count}
            selected={option.value === selected}
            showDivider={index > 0}
            onPress={() => onSelect(option.value)}
          />
        ))}
      </ScrollView>
    </BottomSheetModal>
  );
}

function CategoryOptionRow({
  label,
  count,
  selected,
  showDivider,
  onPress,
}: {
  label: string;
  count: number;
  selected: boolean;
  showDivider: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  return (
    <PressableScale
      scaleOnPress={false}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${count}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        alignItems: 'center',
        borderTopColor: theme.colors.border,
        borderTopWidth: showDivider ? 1 : 0,
        flexDirection: 'row',
        gap: spacing.md,
        minHeight: 44,
        paddingVertical: spacing.sm,
      }}>
      <AppText variant="label" style={selected ? { flex: 1 } : { color: theme.colors.mutedText, flex: 1 }}>
        {label}
      </AppText>
      <AppText variant="metadata" tone="muted">{count}</AppText>
      <View style={{ alignItems: 'flex-end', width: 18 }}>
        {selected ? <AppIcon name="check" size={18} color={theme.colors.text} /> : null}
      </View>
    </PressableScale>
  );
}
