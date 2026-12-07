import { useEffect, useRef } from 'react';
import { Animated, Easing, Modal, PanResponder, Pressable, View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { radius, spacing } from '@/constants/theme';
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
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(300)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(backdropOpacity, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.timing(sheetTranslateY, { toValue: 0, duration: 280, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function dismiss() {
    Animated.parallel([
      Animated.timing(backdropOpacity, { toValue: 0, duration: 150, useNativeDriver: true }),
      Animated.timing(sheetTranslateY, { toValue: 300, duration: 200, useNativeDriver: true }),
    ]).start(onClose);
  }

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gs) => gs.dy > 8 && gs.dy > Math.abs(gs.dx),
      onPanResponderMove: (_, gs) => {
        if (gs.dy > 0) sheetTranslateY.setValue(gs.dy);
      },
      onPanResponderRelease: (_, gs) => {
        if (gs.dy > 60 || gs.vy > 0.5) dismiss();
        else Animated.spring(sheetTranslateY, { toValue: 0, useNativeDriver: true }).start();
      },
    }),
  ).current;

  return (
    <Modal animationType="none" transparent visible onRequestClose={dismiss}>
      <Pressable
        accessibilityLabel="Dismiss"
        style={{ bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 }}
        onPress={dismiss}>
        <Animated.View
          style={{
            backgroundColor: theme.colors.overlay,
            bottom: 0, left: 0, opacity: backdropOpacity, position: 'absolute', right: 0, top: 0,
          }}
        />
      </Pressable>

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
        <View {...panResponder.panHandlers} style={{ alignItems: 'center', paddingTop: spacing.md, paddingBottom: spacing.sm }}>
          <View style={{ backgroundColor: theme.colors.border, borderRadius: radius.pill, height: 4, width: 40 }} />
        </View>

        <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.sm }}>
          <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }} numberOfLines={1}>{title}</AppText>
          <View>
            {actions.map((action, index) => (
              <Pressable
                key={action.key}
                onPress={() => {
                  dismiss();
                  action.onPress();
                }}
                style={({ pressed }) => [
                  {
                    alignItems: 'center',
                    borderTopColor: theme.colors.border,
                    borderTopWidth: index === 0 ? 0 : 1,
                    flexDirection: 'row',
                    gap: spacing.md,
                    paddingVertical: spacing.md,
                  },
                  { backgroundColor: pressed ? theme.colors.subtleSurface : 'transparent' },
                ]}>
                <AppIcon name={action.icon} size={18} color={action.destructive ? theme.colors.danger : theme.colors.text} />
                <AppText style={action.destructive ? { color: theme.colors.danger } : undefined}>{action.label}</AppText>
              </Pressable>
            ))}
          </View>
        </View>
      </Animated.View>
    </Modal>
  );
}
