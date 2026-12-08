import { ScrollView } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// ── Props ─────────────────────────────────────────────────────────────────────

type LooksFilterPillsProps<T extends string> = {
  options: readonly { value: T; label: string }[];
  selected: T;
  onSelect: (value: T) => void;
  /**
   * Pill background when active. Both values render the same ink fill:
   * `theme.accent` is intentionally equal to `theme.text` (near-black /
   * near-white), not a brand color — the two options exist only so callers
   * can name their intent.
   */
  activeColor?: 'text' | 'accent';
};

// ── View ──────────────────────────────────────────────────────────────────────

export function LooksFilterPills<T extends string>({
  options,
  selected,
  onSelect,
  activeColor = 'text',
}: LooksFilterPillsProps<T>) {
  const { theme } = useTheme();
  const activeBg = activeColor === 'text' ? theme.colors.text : theme.colors.accent;
  // Both theme.text and theme.accent are light in the current palette, so
  // inverseText (dark) is correct against either — no need for a fixed white.
  const activeFg = theme.colors.inverseText;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: spacing.xs }}
      style={{ flexShrink: 0 }}>
      {options.map(({ value, label }) => {
        const isActive = selected === value;
        return (
          <PressableScale
            key={value}
            onPress={() => onSelect(value)}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected: isActive }}
            style={{
              backgroundColor: isActive ? activeBg : 'transparent',
              borderColor: isActive ? activeBg : theme.colors.border,
              borderRadius: radius.pill,
              borderWidth: 1,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.xs,
            }}>
            <AppText
              variant="label"
              style={{
                color: isActive ? activeFg : theme.colors.mutedText,
              }}>
              {label}
            </AppText>
          </PressableScale>
        );
      })}
    </ScrollView>
  );
}
