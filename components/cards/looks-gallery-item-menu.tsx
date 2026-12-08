import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// ── A gallery tile's contextual actions — Looks' discreet ellipsis menu ─────
//
// DESIGN.md → Looks (Editorial Collection): secondary actions live here,
// not on the tile. Delete is never a prominent red icon on the tile, and
// "Add to week" is not a button on every card — both are rows in this
// plain hairline-divided action list, reached via a tile's long-press or
// its small ellipsis control. Removing a favourite, deleting a history
// look (all tiers of its request), and removing a closet favourite are
// distinct actions with distinct labels — never one generic "Delete".
//
// Presented through the shared BottomSheetModal (Phase 02A contract). The
// parent mounts this component only while a tile's menu is open and
// unmounts it in `onClose`, so the sheet keeps a local `visible` flag and
// reports `onClose` only from `onDismissed` — after the exit animation —
// rather than being torn down mid-slide (the SuggestedPieceSheet pattern,
// same as WeekDayActionsSheet).
//
// Action timing: tapping a row stores the action and dismisses the sheet;
// the action itself runs from `onDismissed`, after the sheet is fully
// gone. "Add to week" opens WeekPickerModal (another native
// presentation), which must never be presented over a sheet that is still
// leaving. Dismissing with no action chosen (backdrop/drag) just closes.

export type LooksGalleryAction = {
  key: string;
  label: string;
  icon: AppIconName;
  destructive?: boolean;
  onPress: () => void;
};

type Props = {
  title: string;
  actions: LooksGalleryAction[];
  onClose: () => void;
};

export function LooksGalleryItemMenu({ title, actions, onClose }: Props) {
  const { theme } = useTheme();
  const [visible, setVisible] = useState(true);
  const pendingActionRef = useRef<LooksGalleryAction | null>(null);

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
