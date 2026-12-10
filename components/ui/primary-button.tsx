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
  /**
   * Layout of the button's outer node -- the node that participates in
   * the parent's layout. `flex: 1` belongs HERE, never in `style`:
   * `style` lands on the inner animated node, so a flex in `style` does
   * NOT make row buttons equal width (02C: the same trap that bit
   * PressableScale in the 02B Home pilot). The disabled/loading dim
   * lives here too, not in `style`: the inner node's opacity is
   * `undefined` while disabled (PressableScale), which swallows a dim
   * placed in `style` -- the 02A-era dim in `style` never rendered.
   */
  containerStyle?: StyleProp<ViewStyle>;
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
  containerStyle,
}: PrimaryButtonProps) {
  const { theme } = useTheme();
  const isCompact = size === 'compact';
  // Loading implies disabled for interaction (02A) -- and for the dim:
  // the button is not actionable while its work is in flight.
  const isDisabled = disabled || loading;

  const backgroundColor = variant === 'primary' ? theme.colors.text : theme.colors.surface;
  const textColor =
    variant === 'primary' ? theme.colors.inverseText : variant === 'danger' ? theme.colors.danger : theme.colors.text;
  const borderColor = variant === 'danger' ? theme.colors.danger : theme.colors.border;

  const button = (
    <PressableScale
      disabled={isDisabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      testID={testID}
      containerStyle={[
        // A sane default so a button sharing a row (e.g. beside another
        // button, or with a long dynamic label) shrinks to fit rather than
        // overflowing the viewport — a real, on-device-reported bug (the
        // Closet bulk-commit button grew unbounded with a long wardrobe
        // name). The label itself still truncates with an ellipsis below
        // as a second line of defense. A caller needing different growth
        // behaviour (e.g. a full-width footer button) overrides this via
        // its own `containerStyle`, which comes after and so wins.
        { flexShrink: 1 },
        containerStyle,
        // The dim lives on the OUTER node, after the caller's layout:
        // the inner node's opacity is `undefined` while disabled, so a
        // dim in `style` is swallowed and never renders (02C). Last
        // entry wins, so the dim always holds when disabled.
        isDisabled ? { opacity: motion.press.opacityDisabled } : undefined,
      ]}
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
          paddingHorizontal: isCompact ? spacing.md : spacing.lg,
        },
        style,
      ]}>
      {loading ? (
        <VestureOrbit size="small" color={textColor} />
      ) : icon ? (
        <AppIcon name={icon} size={isCompact ? 16 : 18} color={textColor} />
      ) : null}
      <Text style={[typography.button, { color: textColor }]} numberOfLines={1} ellipsizeMode="tail">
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
