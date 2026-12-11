// Compact wardrobe selector for the Closet header (C03) — a single
// tappable row: the "Wardrobe" label, the current wardrobe's name (or
// "All my closet"), and a chevron. Tapping opens the picker sheet; the
// parent owns the sheet state. No card, no pill row — one hairline
// row under the Clothing/Fragrances selector.
//
// Display-name rule (F0): a non-null `value` must NEVER render
// "All my closet" — that label is only correct when no wardrobe is
// selected at all. If the id is not (yet) in the list, the name is
// unknown, not "All my closet": while the shared store is still
// loading, a neutral placeholder renders; once loaded, a missing id
// means the scope is invalid (the parent's fallback effect resets it),
// so the placeholder is only ever transient.
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { WardrobeCollection } from '@/hooks/use-wardrobes';

type Props = {
  /** Selected wardrobe id, or null for All my closet. */
  value: string | null;
  wardrobes: WardrobeCollection[];
  /** True while the shared wardrobe store is still loading its first
   * list — a non-null `value` not yet in the list renders a neutral
   * placeholder, never the false "All my closet" fallback. */
  isLoading?: boolean;
  onPress: () => void;
  /** Row label — "Wardrobe" in the Closet header, "Use pieces from" in the creation forms. */
  label?: string;
  /** When set, renders a small "+" affordance before the chevron for
   * bulk-adding more pieces into the selected wardrobe — the Closet
   * header's own "add more" entry point for an already-populated
   * wardrobe (previously reachable only via the "Closet tools" menu).
   * Omitted by callers like GenerateOutfitsModal that only need scope
   * selection, not membership editing. */
  onAddItems?: () => void;
};

export function WardrobeSelector({ value, wardrobes, isLoading = false, onPress, label = 'Wardrobe', onAddItems }: Props) {
  const { theme } = useTheme();
  // null value → All my closet (correct). Non-null value found → its
  // name. Non-null value NOT found → unknown, never "All my closet".
  const found = value ? wardrobes.find((w) => w.id === value) : undefined;
  const name = value ? (found?.name ?? null) : 'All my closet';

  return (
    <View
      style={{
        alignItems: 'center',
        borderBottomColor: theme.colors.border,
        borderBottomWidth: 1,
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: spacing.sm,
      }}>
      <PressableScale
        scaleOnPress={false}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${name ?? (isLoading ? 'loading' : 'wardrobe')}`}
        testID="wardrobe-selector"
        onPress={onPress}
        style={{ alignItems: 'center', flex: 1, flexDirection: 'row', gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm }}>
          <AppText variant="label" tone="muted">
            {label}
          </AppText>
          {name ? (
            <AppText>{name}</AppText>
          ) : (
            <AppText tone="muted">…</AppText>
          )}
        </View>
        <AppIcon color={theme.colors.subtleText} name="chevron-down" size={18} />
      </PressableScale>
      {onAddItems ? (
        <PressableScale
          scaleOnPress={false}
          accessibilityRole="button"
          accessibilityLabel={`Add items to ${name ?? 'wardrobe'}`}
          testID="wardrobe-selector-add-items"
          hitSlop={8}
          onPress={onAddItems}>
          <AppIcon color={theme.colors.text} name="add" size={20} />
        </PressableScale>
      ) : null}
    </View>
  );
}
