import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

type ProfileMenuSheetProps = {
  onClose: () => void;
  onSignOut: () => void;
};

type MenuRow = {
  key: string;
  icon: AppIconName;
  label: string;
  danger?: boolean;
  onPress: () => void;
};

// Opened from Home's header profile entry point -- not a tab. Holds every
// destination the old "More" tab used to, plus Profile itself, as one plain
// hairline-divided list (no per-row card box) rather than the old boxed rows.
//
// Presented through the shared BottomSheetModal (Phase 02A contract), which
// owns the motion tokens, Reduce Motion, drag-to-dismiss, safe-area insets
// (via its nested SafeAreaProvider — the old hand-rolled Modal read insets
// from outside its own native window, so content could sit under the
// Dynamic Island) and backdrop. The parent mounts this component only while
// the menu is open and unmounts it in `onClose`, so the sheet keeps a local
// `visible` flag and reports `onClose` only from `onDismissed` — after the
// exit animation — rather than being torn down mid-slide (the
// WeekDayActionsSheet pattern). A tapped row stores its navigation and
// dismisses; the navigation itself runs from `onDismissed`, after the sheet
// is fully gone, so a new screen never presents over a leaving sheet.
export function ProfileMenuSheet({ onClose, onSignOut }: ProfileMenuSheetProps) {
  const { theme } = useTheme();
  const [visible, setVisible] = useState(true);
  const pendingActionRef = useRef<(() => void) | null>(null);

  function handleDismissed() {
    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    onClose();
    action?.();
  }

  const rows: MenuRow[] = [
    { key: 'profile', icon: 'person', label: 'Profile', onPress: () => router.push('/profile') },
    { key: 'travel', icon: 'suitcase', label: 'Travel Planner', onPress: () => router.push('/travel-planner') },
    { key: 'haircut', icon: 'person', label: 'Haircut Planner', onPress: () => router.push('/haircut-planner') },
    { key: 'settings', icon: 'settings', label: 'Settings', onPress: () => router.push('/settings') },
    { key: 'sign-out', icon: 'log-out', label: 'Sign out', danger: true, onPress: onSignOut },
  ];

  return (
    <BottomSheetModal
      visible={visible}
      onClose={() => setVisible(false)}
      onDismissed={handleDismissed}
      accessibilityLabel="Profile menu">
      {/* Rows — plain hairline-divided list, no per-row card. The sheet owns
          the bottom home-indicator inset, so this only adds its own padding. */}
      <View style={{ paddingBottom: spacing.xl, paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
        {rows.map((row, index) => (
          <PressableScale
            key={row.key}
            scaleOnPress={false}
            accessibilityRole="button"
            accessibilityLabel={row.label}
            onPress={() => {
              if (!visible || pendingActionRef.current) return;
              pendingActionRef.current = row.onPress;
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
            <AppIcon color={row.danger ? theme.colors.danger : theme.colors.text} name={row.icon} size={18} />
            <AppText style={{ flex: 1, color: row.danger ? theme.colors.danger : theme.colors.text }}>{row.label}</AppText>
            {row.danger ? null : <AppIcon color={theme.colors.subtleText} name="chevron-right" size={14} />}
          </PressableScale>
        ))}
      </View>
    </BottomSheetModal>
  );
}
