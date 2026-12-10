import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// ── A day's contextual actions — Week's own discreet ellipsis menu ─────────
//
// DESIGN.md's Week section: a planned day's destructive "remove" action was
// previously a large, disproportionately prominent X icon sitting directly
// beneath the outfit — replaced with this, a plain hairline-divided action
// list reached via a small ellipsis control, the same slide-up sheet
// convention every other contextual sheet in the app already uses
// (CreateSheet/ClosetItemSheet/ImmersiveViewerDetailSheet). "Remove" is
// still destructive-colored and still a single, deliberate tap away — just
// no longer visually dominant.
//
// Presented through the shared BottomSheetModal (Phase 02A contract), which
// owns the motion tokens, Reduce Motion, drag-to-dismiss, safe-area insets
// and backdrop — the hand-rolled Modal/Animated/PanResponder version this
// replaces had hardcoded durations, a quad easing, a bouncy snap-back
// spring, no nested SafeAreaProvider and no Reduce Motion handling. The
// parent mounts this component only while a day's menu is open and unmounts
// it in `onClose`, so the sheet keeps a local `visible` flag and reports
// `onClose` only from `onDismissed` — after the exit animation — rather
// than being torn down mid-slide (the SuggestedPieceSheet pattern).
//
// Action timing: tapping a row stores the action and dismisses the sheet;
// the action itself runs from `onDismissed`, after the sheet is fully
// gone. "Move to another day" opens WeekPickerModal (another native
// presentation), which must never be presented over a sheet that is still
// leaving (DESIGN.md Presentation patterns). Dismissing with no action
// chosen (backdrop/drag) just closes.

export type WeekDayAction = {
  key: string;
  label: string;
  icon: AppIconName;
  destructive?: boolean;
  onPress: () => void;
};

type Props = {
  title: string;
  actions: WeekDayAction[];
  onClose: () => void;
};

export function WeekDayActionsSheet({ title, actions, onClose }: Props) {
  const { theme } = useTheme();
  const [visible, setVisible] = useState(true);
  const pendingActionRef = useRef<WeekDayAction | null>(null);

  function handleDismissed() {
    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    onClose();
    action?.onPress();
  }

  return (
    <BottomSheetModal
      visible={visible}
      onClose={() => setVisible(false)}
      onDismissed={handleDismissed}
      accessibilityLabel={title}>
      <View style={{ gap: spacing.sm, paddingBottom: spacing.xl, paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
        <AppText variant="itemTitle" style={{ color: theme.colors.mutedText }} numberOfLines={1}>{title}</AppText>
        <View>
          {actions.map((action, index) => (
            <PressableScale
              key={action.key}
              scaleOnPress={false}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              onPress={() => {
                if (!visible || pendingActionRef.current) return;
                pendingActionRef.current = action;
                setVisible(false);
              }}
              style={{
                alignItems: 'center',
                borderTopColor: theme.colors.border,
                borderTopWidth: index === 0 ? 0 : 1,
                flexDirection: 'row',
                gap: spacing.md,
                paddingVertical: spacing.md,
              }}>
              <AppIcon name={action.icon} size={18} color={action.destructive ? theme.colors.danger : theme.colors.text} />
              <AppText variant="label" style={action.destructive ? { color: theme.colors.danger } : undefined}>{action.label}</AppText>
            </PressableScale>
          ))}
        </View>
      </View>
    </BottomSheetModal>
  );
}
