import { View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { motion, radius, spacing, typography } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// ── OptionalItemRow ───────────────────────────────────────────────────────────

type OptionalItemRowProps = {
  label: string;
  /** Omit for a self-explanatory toggle (DESIGN.md's Editorial Copywriting rule — don't explain a control that doesn't need it). */
  description?: string;
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean;
};

export function OptionalItemRow({ label, description, checked, onToggle, disabled = false }: OptionalItemRowProps) {
  const { theme } = useTheme();
  return (
    <PressableScale
      scaleOnPress={false}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={label}
      accessibilityHint={description}
      // 22pt icon + 2 x spacing.xs = 34pt visual row; the slop lifts the touch target to the 44pt floor without changing layout.
      hitSlop={{ top: 5, bottom: 5 }}
      onPress={onToggle}
      style={{
        alignItems: 'center',
        flexDirection: 'row',
        gap: spacing.sm,
        opacity: disabled ? motion.press.opacityDisabled : 1,
        paddingVertical: spacing.xs,
      }}>
      <AppIcon
        color={checked ? theme.colors.accent : theme.colors.mutedText}
        name={checked ? 'check-circle' : 'circle'}
        size={22}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="label">
          {label}
        </AppText>
        {description ? (
          <AppText variant="metadata" tone="muted">
            {description}
          </AppText>
        ) : null}
      </View>
    </PressableScale>
  );
}

// ── ActionPill ────────────────────────────────────────────────────────────────

type ActionPillProps = {
  label: string;
  icon?: AppIconName;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  /** Equal-width, centered in its row — use when a row of pills should read as one symmetrical group (e.g. Library/Camera/Closet) rather than left-aligned, differently-sized buttons. */
  fullWidth?: boolean;
};

export function ActionPill({ label, icon, onPress, disabled = false, loading = false, fullWidth = false }: ActionPillProps) {
  const { theme } = useTheme();
  return (
    <PressableScale
      disabled={disabled || loading}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      // Equal-width pills in a row need flex on the OUTER Pressable
      // (containerStyle): flex on the inner animated view alone sizes each
      // pill to its own label (see docs/phase-02a-interaction-contracts.md).
      containerStyle={fullWidth ? { flex: 1 } : undefined}
      style={{
        alignItems: 'center',
        backgroundColor: theme.colors.subtleSurface,
        borderColor: loading ? theme.colors.accent : theme.colors.border,
        borderRadius: radius.sm,
        borderWidth: 1,
        flex: fullWidth ? 1 : undefined,
        flexDirection: 'row',
        gap: spacing.xs,
        justifyContent: 'center',
        minHeight: 44,
        opacity: disabled ? motion.press.opacityDisabled : 1,
        paddingHorizontal: spacing.md,
      }}>
      {loading ? (
        <VestureOrbit size="small" color={theme.colors.accent} />
      ) : icon ? (
        <AppIcon color={theme.colors.text} name={icon} size={16} />
      ) : null}
      <AppText style={[typography.button, loading ? { color: theme.colors.accent } : undefined]}>{label}</AppText>
    </PressableScale>
  );
}
