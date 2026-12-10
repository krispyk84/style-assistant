import { useEffect, useRef } from 'react';
import { Animated, Easing, PanResponder, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { StylistsNote } from '@/components/outfit-anatomy/StylistsNote';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { motion, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// ── A light preview + navigation launcher, not a second Outfit Details ──────
//
// DESIGN.md's "Immersive Outfit Viewer" → "Bidirectional navigation"
// section. Reached by swiping up on the image, tapping the bottom handle,
// or tapping the top "..." control. Hierarchy: title → date/occasion →
// "Outfit details" (a prominent, explicit navigation action to the real
// canonical Outfit Details screen — components/outfit-anatomy/PiecesGrid)
// → the caller's own contextual actions (e.g. "Wear this") → the stylist's
// note, as a progressive-disclosure excerpt. This sheet no longer renders
// the garment grid itself — an earlier version did, which meant the app had
// two different "see the pieces" experiences with no link between them.
// Built on the same core-Animated + PanResponder sheet convention as
// CreateSheet/ProfileMenuSheet (not Reanimated) -- it's a content sheet,
// not the continuous pinch/pan gesture surface; consistency with every
// other sheet in the app matters more here than using the newer primitives.
//
// NOTE (Phase 05B): this sheet deliberately does NOT use BottomSheetModal —
// it renders inside the Immersive Outfit Viewer's own core-RN Modal, and a
// second Modal nested inside it would open a second native window with its
// own backdrop, breaking the viewer's gesture arbitration. It keeps the
// hand-rolled Animated/PanResponder shell, but the timings now come from
// the motion tokens (mirroring BottomSheetModal's own values) and the
// controls are canonical (PrimaryButton / PressableScale). The backdrop
// stays a plain Pressable — the same as BottomSheetModal's own backdrop,
// which also carries no press feedback.

export type ImmersiveViewerDetail = {
  title?: string;
  subtitle?: string;
  whyItWorks?: string;
  stylingDirection?: string;
  fitNotes?: string[];
  /** Set only when the recommendation came from a named stylist persona (Ask a stylist). */
  stylistName?: string | null;
};

export type ImmersiveViewerAction = {
  key: string;
  label: string;
  icon?: AppIconName;
  destructive?: boolean;
  onPress: () => void;
};

type Props = {
  detail?: ImmersiveViewerDetail;
  actions?: ImmersiveViewerAction[];
  /** Navigates to the current look's own canonical Outfit Details screen (or simply dismisses, when the calling screen already shows it) — see immersive-outfit-viewer.tsx's resolveOutfitDetailsDestination wiring. Always provided by the viewer; this sheet just renders it prominently. */
  onOutfitDetails: () => void;
  onClose: () => void;
};

export function ImmersiveViewerDetailSheet({ detail, actions, onOutfitDetails, onClose }: Props) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(400)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(backdropOpacity, { toValue: 1, duration: motion.duration.crossfade, useNativeDriver: true }),
      Animated.timing(sheetTranslateY, {
        toValue: 0,
        duration: motion.duration.modal,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function dismiss() {
    Animated.parallel([
      Animated.timing(backdropOpacity, { toValue: 0, duration: motion.duration.crossfade, useNativeDriver: true }),
      Animated.timing(sheetTranslateY, {
        toValue: 400,
        duration: motion.duration.crossfade,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }),
    ]).start(onClose);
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
          Animated.spring(sheetTranslateY, { toValue: 0, useNativeDriver: true, ...motion.spring.standard }).start();
        }
      },
    }),
  ).current;

  return (
    <>
      <Pressable
        accessibilityLabel="Dismiss outfit details"
        style={{ bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 }}
        onPress={dismiss}>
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

      <Animated.View
        style={{
          backgroundColor: theme.colors.surface,
          borderTopLeftRadius: radius.lg,
          borderTopRightRadius: radius.lg,
          bottom: 0,
          left: 0,
          maxHeight: '72%',
          position: 'absolute',
          right: 0,
          transform: [{ translateY: sheetTranslateY }],
        }}>
        <View {...panResponder.panHandlers} style={{ alignItems: 'center', paddingTop: spacing.md, paddingBottom: spacing.sm }}>
          <View style={{ backgroundColor: theme.colors.border, borderRadius: radius.pill, height: 4, width: 40 }} />
        </View>

        <ScrollView
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: insets.bottom + spacing.xl, gap: spacing.lg }}
          showsVerticalScrollIndicator={false}>
          {detail?.title ? (
            <View style={{ gap: 2 }}>
              {detail.subtitle ? (
                <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>{detail.subtitle}</AppText>
              ) : null}
              <AppText variant="itemTitle">{detail.title}</AppText>
            </View>
          ) : null}

          {/* "Outfit details" — the prominent, explicit path to the real
              canonical Outfit Details screen (DESIGN.md's "Bidirectional
              navigation"). Deliberately NOT routed through this sheet's own
              dismiss() — the parent viewer owns a single coordinated
              close(+optional push) sequence, see immersive-outfit-viewer.tsx. */}
          <PrimaryButton label="Outfit details" icon="shirt" onPress={onOutfitDetails} />

          {actions?.length ? (
            <View>
              {actions.map((action, index) => (
                <PressableScale
                  key={action.key}
                  scaleOnPress={false}
                  accessibilityRole="button"
                  accessibilityLabel={action.label}
                  onPress={() => {
                    dismiss();
                    action.onPress();
                  }}
                  style={{
                    alignItems: 'center',
                    borderTopColor: theme.colors.border,
                    borderTopWidth: index === 0 ? 0 : 1,
                    flexDirection: 'row',
                    gap: spacing.md,
                    paddingVertical: spacing.md,
                  }}>
                  {action.icon ? (
                    <AppIcon name={action.icon} size={18} color={action.destructive ? theme.colors.danger : theme.colors.text} />
                  ) : null}
                  <AppText style={action.destructive ? { color: theme.colors.danger } : undefined}>{action.label}</AppText>
                </PressableScale>
              ))}
            </View>
          ) : null}

          <StylistsNote
            whyItWorks={detail?.whyItWorks}
            stylingDirection={detail?.stylingDirection}
            fitNotes={detail?.fitNotes}
            stylistName={detail?.stylistName}
          />
        </ScrollView>
      </Animated.View>
    </>
  );
}
