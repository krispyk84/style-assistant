import { Href, Link } from 'expo-router';
import { GestureResponderEvent, StyleProp, Text, ViewStyle } from 'react-native';

import { radius, spacing, typography } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { PressableScale } from '@/components/ui/pressable-scale';
import { VestureOrbit } from '@/components/ui/vesture-orbit';

type PrimaryButtonProps = {
  label: string;
  href?: Href;
  onPress?: (event: GestureResponderEvent) => void;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
  /** Shows a small monochromatic Orbit beside the label instead of changing the button's size — the label itself still communicates state (e.g. "Saving"), the Orbit just adds a visual cue. Implies `disabled` (prevents duplicate submissions). */
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function PrimaryButton({ label, href, onPress, variant = 'primary', disabled = false, loading = false, style }: PrimaryButtonProps) {
  const { theme } = useTheme();
  const backgroundColor = variant === 'primary' ? theme.colors.text : theme.colors.surface;
  const textColor = variant === 'primary' ? theme.colors.inverseText : theme.colors.text;

  const button = (
    <PressableScale
      disabled={disabled || loading}
      onPress={onPress}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      style={[
        {
          alignItems: 'center',
          backgroundColor,
          borderColor: theme.colors.border,
          borderRadius: radius.sm,
          borderWidth: variant === 'secondary' ? 1 : 0,
          flexDirection: 'row',
          gap: spacing.sm,
          justifyContent: 'center',
          minHeight: 50,
          opacity: disabled ? 0.6 : 1,
          paddingHorizontal: spacing.lg,
        },
        style,
      ]}>
      {loading ? <VestureOrbit size="small" color={textColor} /> : null}
      <Text style={[typography.button, { color: textColor }]}>
        {label}
      </Text>
    </PressableScale>
  );

  if (!href) {
    return button;
  }

  return (
    <Link href={href} asChild>
      {button}
    </Link>
  );
}
