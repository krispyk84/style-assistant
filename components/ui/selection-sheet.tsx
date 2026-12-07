import { useEffect, useRef } from 'react';
import { Animated, Easing, Modal, PanResponder, Pressable, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// ── A generic single-select bottom sheet ────────────────────────────────────
//
// Replaces a horizontally-scrolling pill row with a tappable property row
// (PropertyRow) + this sheet — DESIGN.md's wardrobe capture/detail
// redesign. Same slide-up-sheet convention every other contextual sheet in
// the app already uses (CreateSheet/ClosetItemSheet/WeekDayActionsSheet):
// a plain hairline-divided list, no per-row card, no pill geometry.

export type SelectionSheetOption<T extends string> = { value: T; label: string };

type Props<T extends string> = {
  title: string;
  options: readonly SelectionSheetOption<T>[];
  value: T | undefined;
  /** Tapping the already-selected option clears it (toggle-off) — matches the prior pill-picker's behavior. */
  onSelect: (value: T | undefined) => void;
  onClose: () => void;
};

export function SelectionSheet<T extends string>({ title, options, value, onSelect, onClose }: Props<T>) {
  const { theme } = useTheme();
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(400)).current;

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
      Animated.timing(sheetTranslateY, { toValue: 400, duration: 200, useNativeDriver: true }),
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

  function select(next: T) {
    onSelect(next === value ? undefined : next);
    dismiss();
  }

  return (
    <Modal animationType="none" transparent visible onRequestClose={dismiss}>
      <Pressable accessibilityLabel="Dismiss" style={{ bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 }} onPress={dismiss}>
        <Animated.View
          style={{ backgroundColor: theme.colors.overlay, bottom: 0, left: 0, opacity: backdropOpacity, position: 'absolute', right: 0, top: 0 }}
        />
      </Pressable>

      <Animated.View
        style={{
          backgroundColor: theme.colors.surface,
          borderTopLeftRadius: radius.lg,
          borderTopRightRadius: radius.lg,
          bottom: 0,
          left: 0,
          maxHeight: '75%',
          position: 'absolute',
          right: 0,
          transform: [{ translateY: sheetTranslateY }],
        }}>
        <View {...panResponder.panHandlers} style={{ alignItems: 'center', paddingBottom: spacing.sm, paddingTop: spacing.md }}>
          <View style={{ backgroundColor: theme.colors.border, borderRadius: radius.pill, height: 4, width: 40 }} />
        </View>

        <View style={{ paddingBottom: spacing.sm, paddingHorizontal: spacing.lg }}>
          <AppText variant="itemTitle">{title}</AppText>
        </View>

        <View style={{ paddingBottom: spacing.xl, paddingHorizontal: spacing.lg }}>
          {options.map((option, index) => {
            const selected = option.value === value;
            return (
              <Pressable
                key={option.value}
                onPress={() => select(option.value)}
                style={({ pressed }) => [
                  {
                    alignItems: 'center',
                    borderTopColor: theme.colors.border,
                    borderTopWidth: index === 0 ? 0 : 1,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    paddingVertical: spacing.md,
                  },
                  { backgroundColor: pressed ? theme.colors.subtleSurface : 'transparent' },
                ]}>
                <AppText>{option.label}</AppText>
                {selected ? <AppIcon color={theme.colors.accent} name="check" size={18} /> : null}
              </Pressable>
            );
          })}
        </View>
      </Animated.View>
    </Modal>
  );
}
