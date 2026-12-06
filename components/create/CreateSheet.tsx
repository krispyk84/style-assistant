import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Animated, Easing, Modal, PanResponder, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

type CreateSheetProps = {
  onClose: () => void;
  /** Opens the existing closet-only "Generate 5 Outfits" modal -- reuses that proven generation path verbatim. */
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

export function CreateSheet({ onClose, onBuildFromCloset, isClosetReady, closetReadinessHint }: CreateSheetProps) {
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

  const rows: CreateRow[] = [
    {
      key: 'style-a-piece',
      icon: 'shirt',
      title: 'Style a piece',
      description: 'Start with one garment. Explore what goes with it.',
      onPress: () => dismiss(() => router.push({ pathname: '/create-look', params: { fresh: String(Date.now()) } })),
    },
    {
      key: 'build-from-closet',
      icon: 'closet',
      title: 'Build from closet',
      description: 'Create looks using only what you own.',
      disabled: !isClosetReady,
      disabledHint: closetReadinessHint,
      onPress: () => dismiss(onBuildFromCloset),
    },
    {
      key: 'ask-a-stylist',
      icon: 'chat',
      title: 'Ask a stylist',
      description: 'Tell us what you need. Get a personalized look.',
      onPress: () => dismiss(() => router.push('/stylist-outfit')),
    },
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

        <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.md }}>
          <AppText variant="sectionTitle">Create a look</AppText>
        </View>

        {/* Rows — plain hairline-divided list, no promo cards */}
        <View style={{ paddingHorizontal: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}>
          {rows.map((row, index) => (
            <Pressable
              key={row.key}
              disabled={row.disabled}
              onPress={row.onPress}
              style={({ pressed }) => [
                {
                  alignItems: 'center' as const,
                  borderTopColor: theme.colors.border,
                  borderTopWidth: index === 0 ? 0 : 1,
                  flexDirection: 'row' as const,
                  gap: spacing.md,
                  opacity: row.disabled ? 0.5 : 1,
                  paddingVertical: spacing.md,
                },
                { backgroundColor: pressed && !row.disabled ? theme.colors.subtleSurface : 'transparent' },
              ]}>
              <AppIcon color={theme.colors.text} name={row.icon} size={20} />
              <View style={{ flex: 1, gap: 2 }}>
                <AppText style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600' }}>{row.title}</AppText>
                <AppText tone="muted" style={{ fontSize: 13, lineHeight: 18 }}>
                  {row.disabled && row.disabledHint ? row.disabledHint : row.description}
                </AppText>
              </View>
              {row.disabled ? null : <AppIcon color={theme.colors.subtleText} name="chevron-right" size={14} />}
            </Pressable>
          ))}
        </View>
      </Animated.View>
    </Modal>
  );
}
