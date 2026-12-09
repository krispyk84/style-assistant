// Compact wardrobe selector for the Closet header (C03) — a single
// tappable row: the "Wardrobe" label, the current wardrobe's name (or
// "All my closet"), and a chevron. Tapping opens the picker sheet; the
// parent owns the sheet state. No card, no pill row — one hairline
// row under the Clothing/Fragrances selector.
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
  onPress: () => void;
};

export function WardrobeSelector({ value, wardrobes, onPress }: Props) {
  const { theme } = useTheme();
  const name = value ? (wardrobes.find((w) => w.id === value)?.name ?? 'All my closet') : 'All my closet';

  return (
    <PressableScale
      scaleOnPress={false}
      accessibilityRole="button"
      accessibilityLabel={`Wardrobe, ${name}`}
      onPress={onPress}
      style={{
        alignItems: 'center',
        borderBottomColor: theme.colors.border,
        borderBottomWidth: 1,
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: spacing.sm,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm }}>
        <AppText variant="label" tone="muted">
          Wardrobe
        </AppText>
        <AppText>{name}</AppText>
      </View>
      <AppIcon color={theme.colors.subtleText} name="chevron-down" size={18} />
    </PressableScale>
  );
}
