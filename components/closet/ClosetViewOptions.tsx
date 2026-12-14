import { useRef } from 'react';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { ClosetDensity } from '@/app/(app)/closet-grid-utils';
import type { ClosetSortMode } from '@/app/(app)/useClosetNavigation';

// ── Closet View options — the compact menu for how the wardrobe is shown ────
// (WP3, Craft Pass 08). Density is three plain selection rows here, not
// three permanent controls in the header: 2 columns detailed editorial,
// 3 everyday (the default), 4 compact rapid scanning. Organization
// (grouped by category vs most recent first) and the category filter live
// in the same sheet, so the header stays one compact toolbar row and the
// gallery reaches the first viewport.
//
// Density and organization apply immediately and close the sheet, so the
// user sees the result at once. The category filter opens the existing
// CategoryFilterModal deferred from onDismissed (the CreateSheet pattern):
// a sheet never opens over this leaving sheet.

const DENSITY_ROWS: { density: ClosetDensity; title: string; description: string }[] = [
  { density: 2, title: '2 columns', description: 'Detailed editorial' },
  { density: 3, title: '3 columns', description: 'Everyday' },
  { density: 4, title: '4 columns', description: 'Compact — rapid scanning' },
];

export type ClosetViewOptionsProps = {
  visible: boolean;
  onClose: () => void;
  /** The density the user asked for (persisted). */
  density: ClosetDensity;
  /** The density that actually renders (4 clamps to 3 where not permitted). */
  effectiveDensity: ClosetDensity;
  /** False when 4 columns is not permitted here (narrow viewport / large text). */
  isFourAllowed: boolean;
  sortMode: ClosetSortMode;
  onToggleSort: () => void;
  onDensityChange: (density: ClosetDensity) => void;
  selectedCategory: string | null;
  onFilterPress: () => void;
  /** Fires once the sheet has fully dismissed, before any deferred Filter hand-off — the Closet uses it to restore the gallery's scroll position when nothing was changed (#33). */
  onDismissed?: () => void;
};

export function ClosetViewOptions({
  visible,
  onClose,
  density,
  effectiveDensity,
  isFourAllowed,
  sortMode,
  onToggleSort,
  onDensityChange,
  selectedCategory,
  onFilterPress,
  onDismissed,
}: ClosetViewOptionsProps) {
  const { theme } = useTheme();
  const pendingActionRef = useRef<(() => void) | null>(null);

  function handleDismissed() {
    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    onClose();
    onDismissed?.();
    action?.();
  }

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      onDismissed={handleDismissed}
      accessibilityLabel="Closet view options">
      <View style={{ gap: spacing.lg, paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, paddingTop: spacing.sm }}>
        <AppText variant="itemTitle">View</AppText>

        {/* Density — Craft Pass 08 */}
        <View style={{ gap: spacing.xs }}>
          <AppText variant="eyebrow" tone="muted">Density</AppText>
          <View>
            {DENSITY_ROWS.map((row, index) => {
              const isSelected = effectiveDensity === row.density;
              const isDisabled = row.density === 4 && !isFourAllowed;
              return (
                <PressableScale
                  key={row.density}
                  scaleOnPress={false}
                  disabled={isDisabled}
                  accessibilityRole="button"
                  accessibilityLabel={`${row.title}, ${row.description}`}
                  accessibilityState={{ selected: isSelected, disabled: isDisabled }}
                  onPress={() => {
                    if (row.density !== density) onDensityChange(row.density);
                    onClose();
                  }}
                  style={{
                    alignItems: 'center',
                    borderTopColor: theme.colors.border,
                    borderTopWidth: index === 0 ? 0 : 1,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    opacity: isDisabled ? 0.5 : 1,
                    paddingVertical: spacing.md,
                  }}>
                  <View style={{ gap: 2 }}>
                    <AppText>{row.title}</AppText>
                    <AppText variant="metadata" tone="muted">{row.description}</AppText>
                  </View>
                  {isSelected ? <AppIcon color={theme.colors.accent} name="check" size={18} /> : null}
                </PressableScale>
              );
            })}
          </View>
          {!isFourAllowed ? (
            <AppText variant="secondaryBody" tone="muted">
              4 columns needs a wider screen or smaller text size.
            </AppText>
          ) : null}
        </View>

        {/* Organization — grouped by category vs chronological */}
        <View style={{ gap: spacing.xs }}>
          <AppText variant="eyebrow" tone="muted">Organization</AppText>
          <View>
            <OptionRow
              label="Grouped by category"
              selected={sortMode === 'category'}
              onPress={() => {
                if (sortMode !== 'category') onToggleSort();
                onClose();
              }}
            />
            <OptionRow
              label="Most recent first"
              selected={sortMode === 'recent'}
              showDivider={false}
              onPress={() => {
                if (sortMode !== 'recent') onToggleSort();
                onClose();
              }}
            />
          </View>
        </View>

        {/* Filter — opens the existing category picker after this sheet dismisses */}
        <View style={{ gap: spacing.xs }}>
          <AppText variant="eyebrow" tone="muted">Filter</AppText>
          <PressableScale
            scaleOnPress={false}
            accessibilityRole="button"
            accessibilityLabel={`Filter by category, currently ${selectedCategory ?? 'all items'}`}
            onPress={() => {
              if (pendingActionRef.current) return;
              pendingActionRef.current = onFilterPress;
              onClose();
            }}
            style={{
              alignItems: 'center',
              flexDirection: 'row',
              justifyContent: 'space-between',
              paddingVertical: spacing.md,
            }}>
            <View style={{ gap: 2 }}>
              <AppText>Category</AppText>
              <AppText variant="metadata" tone="muted">{selectedCategory ?? 'All items'}</AppText>
            </View>
            <AppIcon color={theme.colors.subtleText} name="chevron-right" size={16} />
          </PressableScale>
        </View>
      </View>
    </BottomSheetModal>
  );
}

// ── Plain selection row (GenerateOutfitsModal's Formality-row pattern): ──────
// label left, discreet checkmark on the selected value, hairline divider.

function OptionRow({
  label,
  selected,
  showDivider = true,
  onPress,
}: {
  label: string;
  selected: boolean;
  showDivider?: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  return (
    <PressableScale
      scaleOnPress={false}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        alignItems: 'center',
        borderTopColor: theme.colors.border,
        borderTopWidth: showDivider ? 1 : 0,
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: spacing.md,
      }}>
      <AppText>{label}</AppText>
      {selected ? <AppIcon color={theme.colors.accent} name="check" size={18} /> : null}
    </PressableScale>
  );
}
