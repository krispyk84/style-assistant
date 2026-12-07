import { View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { radius, spacing, theme, typography } from '@/constants/theme';

// ── OptionalItemRow ───────────────────────────────────────────────────────────

type OptionalItemRowProps = {
  label: string;
  /** Omit for a self-explanatory toggle (DESIGN.md's Editorial Copywriting rule — don't explain a control that doesn't need it). */
  description?: string;
  checked: boolean;
  onToggle: () => void;
};

export function OptionalItemRow({ label, description, checked, onToggle }: OptionalItemRowProps) {
  return (
    <PressableScale
      scaleOnPress={false}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onToggle}
      style={{
        alignItems: 'center',
        flexDirection: 'row',
        gap: spacing.sm,
        paddingVertical: spacing.xs,
      }}>
      <AppIcon
        color={checked ? theme.colors.accent : theme.colors.mutedText}
        name={checked ? 'check-circle' : 'circle'}
        size={22}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText style={{ color: theme.colors.text, fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 14 }}>
          {label}
        </AppText>
        {description ? (
          <AppText tone="muted" style={{ fontSize: 12, lineHeight: 17 }}>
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
  return (
    <PressableScale
      disabled={disabled || loading}
      onPress={onPress}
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
        opacity: disabled ? 0.5 : 1,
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
