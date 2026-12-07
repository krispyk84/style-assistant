import { Href, Link } from 'expo-router';
import { GestureResponderEvent, StyleProp, Text, ViewStyle } from 'react-native';

import { motion, radius, spacing, typography } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { PressableScale } from '@/components/ui/pressable-scale';
import { VestureOrbit } from '@/components/ui/vesture-orbit';

export type PrimaryButtonVariant = 'primary' | 'secondary' | 'danger';
export type PrimaryButtonSize = 'regular' | 'compact';

type PrimaryButtonProps = {
  label: string;
  href?: Href;
  onPress?: (event: GestureResponderEvent) => void;
  /**
   * `primary` -- ink fill, the one filled action per viewport.
   * `secondary` -- surface + hairline border, everything else.
   * `danger` -- surface + semantic `danger` border/label, for a destructive
   * action (delete, remove, sign out). Never Swiss Vermilion (`brandAccent`)
   * -- that colour is brand, never danger's job (DESIGN.md).
   */
  variant?: PrimaryButtonVariant;
  /** `regular` (50pt, the default) or `compact` (44pt, the touch-target floor) for a button sharing a row or a dense panel. */
  size?: PrimaryButtonSize;
  /** Optional leading icon in the label's colour. Replaced by the Orbit while `loading`, so the button never grows. */
  icon?: AppIconName;
  disabled?: boolean;
  /** Shows a small monochromatic Orbit beside the label instead of changing the button's size — the label itself still communicates state (e.g. "Saving"), the Orbit just adds a visual cue. Implies `disabled` (prevents duplicate submissions). */
  loading?: boolean;
  /** Defaults to the visible label; set only when the label alone is ambiguous out of context. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

const MIN_HEIGHT: Record<PrimaryButtonSize, number> = { regular: 50, compact: 44 };

export function PrimaryButton({
  label,
  href,
  onPress,
  variant = 'primary',
  size = 'regular',
  icon,
  disabled = false,
  loading = false,
  accessibilityLabel,
  accessibilityHint,
  testID,
  style,
}: PrimaryButtonProps) {
  const { theme } = useTheme();
  const isCompact = size === 'compact';

  const backgroundColor = variant === 'primary' ? theme.colors.text : theme.colors.surface;
  const textColor =
    variant === 'primary' ? theme.colors.inverseText : variant === 'danger' ? theme.colors.danger : theme.colors.text;
  const borderColor = variant === 'danger' ? theme.colors.danger : theme.colors.border;

  const button = (
    <PressableScale
      disabled={disabled || loading}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      testID={testID}
      style={[
        {
          alignItems: 'center',
          backgroundColor,
          borderColor,
          borderRadius: radius.sm,
          borderWidth: variant === 'primary' ? 0 : 1,
          flexDirection: 'row',
          gap: isCompact ? spacing.xs : spacing.sm,
          justifyContent: 'center',
          minHeight: MIN_HEIGHT[size],
          opacity: disabled ? motion.press.opacityDisabled : 1,
          paddingHorizontal: isCompact ? spacing.md : spacing.lg,
        },
        style,
      ]}>
      {loading ? (
        <VestureOrbit size="small" color={textColor} />
      ) : icon ? (
        <AppIcon name={icon} size={isCompact ? 16 : 18} color={textColor} />
      ) : null}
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
