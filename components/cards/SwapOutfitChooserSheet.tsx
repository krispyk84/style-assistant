import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

export type SwapOutfitWorkflow = 'buildAroundPiece' | 'askStylist';

type SwapOutfitChooserSheetProps = {
  visible: boolean;
  onPick: (workflow: SwapOutfitWorkflow) => void;
  onDismiss: () => void;
};

// A short-decision bottom sheet (DESIGN.md → Navigation architecture →
// Presentation patterns) choosing between the app's two main outfit-
// generation workflows. Presented through the shared BottomSheetModal
// (Phase 02A) — it previously hand-rolled its own Modal with a bouncy spring
// (overshoot is prohibited), an rgba backdrop instead of `colors.overlay`, no
// exit animation, no drag handle and no safe-area inset. Picking navigates
// (router push), which is safe to start while the sheet's exit animation plays.
export function SwapOutfitChooserSheet({ visible, onPick, onDismiss }: SwapOutfitChooserSheetProps) {
  const { theme } = useTheme();

  const options: { workflow: SwapOutfitWorkflow; icon: 'shirt' | 'chat'; label: string; description: string }[] = [
    { workflow: 'buildAroundPiece', icon: 'shirt', label: 'Style a piece', description: 'Start from a piece or your closet, formality already matched to this day.' },
    { workflow: 'askStylist', icon: 'chat', label: 'Ask a Stylist', description: 'Let Vittorio or Alessandra pick an outfit for this day.' },
  ];

  return (
    <BottomSheetModal visible={visible} onClose={onDismiss} accessibilityLabel="Swap this day's outfit">
      <View style={{ gap: spacing.sm, paddingBottom: spacing.lg, paddingHorizontal: spacing.lg, paddingTop: spacing.xs }}>
        <AppText variant="itemTitle" style={{ textAlign: 'center', marginBottom: spacing.xs }}>
          Swap this day&apos;s outfit
        </AppText>

        {options.map((opt) => (
          <PressableScale
            key={opt.workflow}
            accessibilityLabel={opt.label}
            accessibilityRole="button"
            onPress={() => { onPick(opt.workflow); onDismiss(); }}
            scaleOnPress={false}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.md,
              backgroundColor: theme.colors.background,
              borderColor: theme.colors.border,
              borderRadius: radius.sm,
              borderWidth: 1,
              padding: spacing.md,
            }}>
            <AppIcon name={opt.icon} color={theme.colors.text} size={18} />
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="label">
                {opt.label}
              </AppText>
              <AppText tone="muted" variant="metadata">
                {opt.description}
              </AppText>
            </View>
          </PressableScale>
        ))}

        <PressableScale
          accessibilityLabel="Cancel"
          accessibilityRole="button"
          onPress={onDismiss}
          scaleOnPress={false}
          style={{
            alignItems: 'center',
            paddingVertical: spacing.md,
            marginTop: spacing.xs,
          }}>
          <AppText tone="muted" variant="label">
            Cancel
          </AppText>
        </PressableScale>
      </View>
    </BottomSheetModal>
  );
}
