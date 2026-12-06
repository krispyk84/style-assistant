import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Animated, Easing, Modal, PanResponder, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { radius, spacing } from '@/constants/theme';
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
export function ProfileMenuSheet({ onClose, onSignOut }: ProfileMenuSheetProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(300)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(backdropOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.timing(sheetTranslateY, {
        toValue: 0,
        duration: 280,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function dismiss(callback?: () => void) {
    Animated.parallel([
      Animated.timing(backdropOpacity, { toValue: 0, duration: 160, useNativeDriver: true }),
      Animated.timing(sheetTranslateY, { toValue: 300, duration: 220, useNativeDriver: true }),
    ]).start(() => {
      onClose();
      callback?.();
    });
  }

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gs) => gs.dy > 8 && gs.dy > Math.abs(gs.dx),
      onPanResponderMove: (_, gs) => {
        if (gs.dy > 0) sheetTranslateY.setValue(gs.dy);
      },
      onPanResponderRelease: (_, gs) => {
        if (gs.dy > 60 || gs.vy > 0.5) {
          dismiss();
        } else {
          Animated.spring(sheetTranslateY, { toValue: 0, useNativeDriver: true }).start();
        }
      },
    })
  ).current;

  const rows: MenuRow[] = [
    { key: 'profile', icon: 'person', label: 'Profile', onPress: () => dismiss(() => router.push('/profile')) },
    { key: 'travel', icon: 'suitcase', label: 'Travel Planner', onPress: () => dismiss(() => router.push('/travel-planner')) },
    { key: 'haircut', icon: 'person', label: 'Haircut Planner', onPress: () => dismiss(() => router.push('/haircut-planner')) },
    { key: 'settings', icon: 'settings', label: 'Settings', onPress: () => dismiss(() => router.push('/settings')) },
    { key: 'sign-out', icon: 'log-out', label: 'Sign out', danger: true, onPress: () => dismiss(onSignOut) },
  ];

  return (
    <Modal animationType="none" transparent visible onRequestClose={() => dismiss()}>
      {/* Backdrop */}
      <Pressable style={{ flex: 1 }} onPress={() => dismiss()}>
        <Animated.View
          style={{
            backgroundColor: theme.colors.overlay,
            bottom: 0,
            left: 0,
            opacity: backdropOpacity,
            position: 'absolute',
            right: 0,
            top: 0,
          }}
        />
      </Pressable>

      {/* Sheet */}
      <Animated.View
        style={{
          backgroundColor: theme.colors.surface,
          borderTopLeftRadius: radius.lg,
          borderTopRightRadius: radius.lg,
          bottom: 0,
          left: 0,
          position: 'absolute',
          right: 0,
          transform: [{ translateY: sheetTranslateY }],
        }}>

        {/* Drag handle */}
        <View
          {...panResponder.panHandlers}
          style={{ alignItems: 'center', paddingTop: spacing.md, paddingBottom: spacing.sm }}>
          <View
            style={{
              backgroundColor: theme.colors.border,
              borderRadius: radius.pill,
              height: 4,
              width: 40,
            }}
          />
        </View>

        {/* Rows — plain hairline-divided list, no per-row card */}
        <View style={{ paddingHorizontal: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}>
          {rows.map((row, index) => (
            <Pressable
              key={row.key}
              onPress={row.onPress}
              style={({ pressed }) => [
                {
                  alignItems: 'center' as const,
                  borderTopColor: theme.colors.border,
                  borderTopWidth: index === 0 ? 0 : 1,
                  flexDirection: 'row' as const,
                  gap: spacing.md,
                  paddingVertical: spacing.md,
                },
                { backgroundColor: pressed ? theme.colors.subtleSurface : 'transparent' },
              ]}>
              <AppIcon color={row.danger ? theme.colors.danger : theme.colors.text} name={row.icon} size={18} />
              <AppText style={{ flex: 1, color: row.danger ? theme.colors.danger : theme.colors.text }}>{row.label}</AppText>
              {row.danger ? null : <AppIcon color={theme.colors.subtleText} name="chevron-right" size={14} />}
            </Pressable>
          ))}
        </View>
      </Animated.View>
    </Modal>
  );
}
