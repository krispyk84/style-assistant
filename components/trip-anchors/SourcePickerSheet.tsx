import { View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

type SourcePickerSheetProps = {
  visible: boolean;
  hasCloset: boolean;
  onPickCloset: () => void;
  onPickCamera: () => void;
  onPickLibrary: () => void;
  onDismiss: () => void;
};

export function SourcePickerSheet({
  visible,
  hasCloset,
  onPickCloset,
  onPickCamera,
  onPickLibrary,
  onDismiss,
}: SourcePickerSheetProps) {
  const { theme } = useTheme();

  const options: { icon: AppIconName; label: string; onPress: () => void; disabled?: boolean }[] = [
    { icon: 'camera', label: 'Camera', onPress: onPickCamera },
    { icon: 'upload', label: 'Upload from library', onPress: onPickLibrary },
    { icon: 'closet', label: hasCloset ? 'Select from closet' : 'No closet items yet', onPress: onPickCloset, disabled: !hasCloset },
  ];

  // Custom animated sheet -> canonical BottomSheetModal (the deferred 02B
  // conversion noted in the old implementation): the sheet owns motion,
  // drag-to-dismiss, safe-area insets and backdrop. The old sheet also used
  // a hardcoded rgba(0,0,0,0.4) backdrop, not a theme token.
  return (
    <BottomSheetModal visible={visible} onClose={onDismiss} accessibilityLabel="Add anchor piece">
      <View style={{ padding: spacing.lg, gap: spacing.sm }}>
        <AppText variant="itemTitle" style={{ textAlign: 'center', marginBottom: spacing.xs }}>
          Add anchor piece
        </AppText>

        {options.map((opt) => (
          <PressableScale
            key={opt.label}
            accessibilityLabel={opt.label}
            accessibilityRole="button"
            accessibilityState={{ disabled: opt.disabled }}
            disabled={opt.disabled}
            onPress={() => { opt.onPress(); onDismiss(); }}
            containerStyle={{ opacity: opt.disabled ? 0.5 : 1 }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.md,
              backgroundColor: opt.disabled ? theme.colors.subtleSurface : theme.colors.background,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              padding: spacing.md,
            }}>
            <AppIcon name={opt.icon} color={opt.disabled ? theme.colors.subtleText : theme.colors.text} size={18} />
            <AppText variant="label" style={{ color: opt.disabled ? theme.colors.subtleText : theme.colors.text }}>
              {opt.label}
            </AppText>
          </PressableScale>
        ))}

        <PressableScale
          accessibilityLabel="Cancel"
          accessibilityRole="button"
          onPress={onDismiss}
          style={{
            alignItems: 'center',
            paddingVertical: spacing.md,
            marginTop: spacing.xs,
          }}>
          <AppText variant="label" tone="muted">
            Cancel
          </AppText>
        </PressableScale>
      </View>
    </BottomSheetModal>
  );
}
