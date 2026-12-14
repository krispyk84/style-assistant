import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// ── Formality rows — one component for every creation mode (Package 03, #55)
//
// Plain hairline-divided rows, sentence-case labels, a visible selected
// state on every row (DNT-R5: "formality rows with visible selected
// state"). Two selection semantics, each with its own established cue:
//
// - `multiple` (Style a piece — one look per selected formality): a
//   checkbox — a filled check-circle when on, an empty circle when off.
// - `single` (Build from closet, Ask a stylist — one formality per
//   request): a trailing check on the chosen row only, the SelectionSheet /
//   Looks Filter pattern.
//
// Same gesture (tap the row, opacity-only feedback — a list row never
// changes size on press) and the same row geometry in both.

export type FormalityRowOption<T extends string> = { value: T; label: string };

type Props<T extends string> = {
  options: readonly FormalityRowOption<T>[];
  selected: readonly T[];
  onPress: (value: T) => void;
  selectionMode: 'single' | 'multiple';
};

export function FormalityRows<T extends string>({ options, selected, onPress, selectionMode }: Props<T>) {
  const { theme } = useTheme();

  return (
    <View>
      {options.map((option, index) => {
        const isSelected = selected.includes(option.value);
        return (
          <PressableScale
            key={option.value}
            scaleOnPress={false}
            accessibilityLabel={option.label}
            accessibilityRole={selectionMode === 'multiple' ? 'checkbox' : 'button'}
            accessibilityState={selectionMode === 'multiple' ? { checked: isSelected } : { selected: isSelected }}
            onPress={() => onPress(option.value)}
            style={{
              alignItems: 'center',
              borderTopColor: theme.colors.border,
              borderTopWidth: index === 0 ? 0 : 1,
              flexDirection: 'row',
              justifyContent: 'space-between',
              paddingVertical: spacing.md,
            }}>
            <AppText style={{ flex: 1, paddingRight: spacing.md }}>{option.label}</AppText>
            {selectionMode === 'multiple' ? (
              <AppIcon
                color={isSelected ? theme.colors.accent : theme.colors.mutedText}
                name={isSelected ? 'check-circle' : 'circle'}
                size={20}
              />
            ) : isSelected ? (
              <AppIcon color={theme.colors.accent} name="check" size={18} />
            ) : null}
          </PressableScale>
        );
      })}
    </View>
  );
}
