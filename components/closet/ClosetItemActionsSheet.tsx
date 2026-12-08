import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// ── A closet item's contextual actions — long-press menu ────────────────────
//
// CP04 (Phase 06): a closet tile's tap opens the item; its long-press opens
// this sheet, the same slide-up sheet convention as the Week day menu
// (`week-day-actions-sheet.tsx`) and every other contextual sheet in the
// app. The actions are existing capabilities only — View details is the
// tap equivalent, Edit opens the item sheet in edit mode, Pair with another
// item enters pair-select mode with this item already selected. Delete lives
// only in the item detail sheet, so there is deliberately no Delete row
// here. In pair-select mode the tile has no long-press at all: its job
// there is selection, and the pairing bar is the affordance.
//
// Presented through the shared BottomSheetModal (Phase 02A contract), which
// owns the motion tokens, Reduce Motion, drag-to-dismiss, safe-area insets
// and backdrop. The parent mounts this component only while an item's menu
// is open and unmounts it in `onClose`, so the sheet keeps a local `visible`
// flag and reports `onClose` only from `onDismissed` — after the exit
// animation — rather than being torn down mid-slide (the
// WeekDayActionsSheet pattern). Action timing matches it too: tapping a row
// stores the action and dismisses the sheet; the action itself runs from
// `onDismissed`, after the sheet is fully gone. Dismissing with no action
// chosen (backdrop/drag) just closes.

export type ClosetItemAction = {
  key: string;
  label: string;
  icon: AppIconName;
  destructive?: boolean;
  onPress: () => void;
};

type Props = {
  title: string;
  actions: ClosetItemAction[];
  onClose: () => void;
};

export function ClosetItemActionsSheet({ title, actions, onClose }: Props) {
  const { theme } = useTheme();
  const [visible, setVisible] = useState(true);
  const pendingActionRef = useRef<ClosetItemAction | null>(null);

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
