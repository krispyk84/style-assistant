import { ScrollView, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { useTheme } from '@/contexts/theme-context';
import { radius, spacing } from '@/constants/theme';

type PillPickerProps<T extends string> = {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T | undefined;
  onChange: (value: T | undefined) => void;
};

export function PillPicker<T extends string>({ label, options, value, onChange }: PillPickerProps<T>) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      <AppText variant="label" tone="muted">
        {label}
      </AppText>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.xs, paddingVertical: 2 }}>
        {options.map((opt) => {
          const active = value === opt.value;
          return (
            <PressableScale
              key={opt.value}
              onPress={() => onChange(active ? undefined : opt.value)}
              style={{
                borderRadius: radius.pill,
                borderWidth: 1,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.xs,
                backgroundColor: active ? theme.colors.accent : theme.colors.surface,
                borderColor: active ? theme.colors.accent : theme.colors.border,
              }}>
              <AppText variant="label" style={{ color: active ? theme.colors.inverseText : theme.colors.text }}>
                {opt.label}
              </AppText>
            </PressableScale>
          );
        })}
      </ScrollView>
    </View>
  );
}
