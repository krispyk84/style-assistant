import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { motion, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

type CreateSheetProps = {
  onClose: () => void;
  /** Opens the closet-only Build from closet configuration sheet (GenerateOutfitsModal). */
  onBuildFromCloset: () => void;
  /** Whether the closet currently has enough items for closet-only generation. */
  isClosetReady: boolean;
  /** Shown under "Build from closet" when isClosetReady is false, e.g. "Add 3 more items to unlock". */
  closetReadinessHint?: string | null;
};

type CreateRow = {
  key: string;
  icon: AppIconName;
  title: string;
  description: string;
  disabled?: boolean;
  disabledHint?: string | null;
  onPress: () => void;
};

// The central Create entry point — three creation paths as one plain
// hairline-divided list (no promo cards), following the ClosetOptionRow
// shape: itemTitle row title, secondaryBody muted description.
//
// Presented through the shared BottomSheetModal (Phase 02A contract), which
// owns the motion tokens, Reduce Motion, drag-to-dismiss, safe-area insets
// (via its nested SafeAreaProvider — the old hand-rolled Modal read insets
// from outside its own native window) and backdrop. The parent mounts this
// component only while the sheet is open and unmounts it in `onClose`, so
// the sheet keeps a local `visible` flag and reports `onClose` only from
// `onDismissed` — after the exit animation — rather than being torn down
// mid-slide (the WeekDayActionsSheet pattern). A tapped row stores its
// navigation and dismisses; the navigation itself runs from `onDismissed`,
// after the sheet is fully gone, so a new screen (or the Generate Outfits
// modal) never presents over a leaving sheet.
export function CreateSheet({ onClose, onBuildFromCloset, isClosetReady, closetReadinessHint }: CreateSheetProps) {
  const { theme } = useTheme();
  const [visible, setVisible] = useState(true);
  const pendingActionRef = useRef<(() => void) | null>(null);

  function handleDismissed() {
    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    onClose();
    action?.();
  }

  const rows: CreateRow[] = [
    {
      key: 'style-a-piece',
      icon: 'shirt',
      title: 'Style a piece',
      description: 'Start with one garment. Explore what goes with it.',
      onPress: () => router.push({ pathname: '/create-look', params: { fresh: String(Date.now()) } }),
    },
    {
      key: 'build-from-closet',
      icon: 'closet',
      title: 'Build from closet',
      description: 'Create looks using only what you own.',
      disabled: !isClosetReady,
      disabledHint: closetReadinessHint,
      onPress: onBuildFromCloset,
    },
    {
      key: 'ask-a-stylist',
      icon: 'chat',
      title: 'Ask a stylist',
      // #46 (Package 03): one name — "Ask a stylist" — here, on the
      // screen title and in the primary action ("Ask Alessandra for 3
      // looks"). The description says who you talk to and what comes back.
      description: 'Tell a stylist what you need. Get looks in their style.',
      onPress: () => router.push('/stylist-outfit'),
    },
  ];

  return (
    <BottomSheetModal
      visible={visible}
      onClose={() => setVisible(false)}
      onDismissed={handleDismissed}
      accessibilityLabel="Create a look">
      <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, paddingTop: spacing.sm }}>
        <View style={{ paddingBottom: spacing.md }}>
          <AppText variant="itemTitle">Create a look</AppText>
        </View>

        {/* Rows — plain hairline-divided list, no promo cards */}
        <View>
          {rows.map((row, index) => (
            <PressableScale
              key={row.key}
              scaleOnPress={false}
              disabled={row.disabled}
              accessibilityRole="button"
              accessibilityLabel={row.title}
              accessibilityState={{ disabled: row.disabled }}
              onPress={() => {
                if (!visible || pendingActionRef.current) return;
                pendingActionRef.current = row.onPress;
                setVisible(false);
              }}
              containerStyle={{ opacity: row.disabled ? motion.press.opacityDisabled : 1 }}
              style={{
                alignItems: 'center',
                borderTopColor: theme.colors.border,
                borderTopWidth: index === 0 ? 0 : 1,
                flexDirection: 'row',
                gap: spacing.md,
                paddingVertical: spacing.md,
              }}>
              <AppIcon color={theme.colors.text} name={row.icon} size={20} />
              <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="itemTitle">{row.title}</AppText>
                <AppText variant="secondaryBody" tone="muted">
                  {row.disabled && row.disabledHint ? row.disabledHint : row.description}
                </AppText>
              </View>
              {row.disabled ? null : <AppIcon color={theme.colors.subtleText} name="chevron-right" size={14} />}
            </PressableScale>
          ))}
        </View>
      </View>
    </BottomSheetModal>
  );
}
