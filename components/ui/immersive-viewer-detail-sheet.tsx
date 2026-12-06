import { useEffect, useRef } from 'react';
import { Animated, Easing, PanResponder, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// ── Outfit information + contextual actions ─────────────────────────────────
//
// DESIGN.md's "Immersive Outfit Viewer" section folds sections 5 ("Outfit
// information") and 6 ("Contextual actions") of the brief into ONE sheet --
// reached by swiping up on the image, tapping the bottom handle, or tapping
// the top "..." control. Keeping a single surface (rather than a separate
// info sheet AND a separate actions menu) is the more minimal reading of
// "exceptionally restrained interface elements" / "progressive disclosure."
// Built on the same core-Animated + PanResponder sheet convention as
// CreateSheet/ProfileMenuSheet (not Reanimated) -- it's a content sheet, not
// the continuous pinch/pan gesture surface; consistency with every other
// sheet in the app matters more here than using the newer primitives.

export type ImmersiveViewerDetailPiece = {
  label: string;
  value: string;
  owned?: boolean;
};

export type ImmersiveViewerDetail = {
  title?: string;
  subtitle?: string;
  pieces?: ImmersiveViewerDetailPiece[];
  whyItWorks?: string;
  stylingDirection?: string;
  fitNotes?: string[];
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
  onClose: () => void;
};

export function ImmersiveViewerDetailSheet({ detail, actions, onClose }: Props) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(400)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(backdropOpacity, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.timing(sheetTranslateY, {
        toValue: 0,
        duration: 280,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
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
        if (gs.dy > 60 || gs.vy > 0.5) {
          dismiss();
        } else {
          Animated.spring(sheetTranslateY, { toValue: 0, useNativeDriver: true }).start();
        }
      },
    }),
  ).current;

  const hasInfo = Boolean(
    detail && (detail.pieces?.length || detail.whyItWorks || detail.stylingDirection || detail.fitNotes?.length),
  );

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

          {detail?.whyItWorks ? (
            <View style={{ gap: spacing.xs }}>
              <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>Why This Works</AppText>
              <AppText tone="muted">{detail.whyItWorks}</AppText>
            </View>
          ) : null}

          {detail?.pieces?.length ? (
            <View style={{ gap: spacing.sm }}>
              <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>The Look</AppText>
              <View style={{ gap: spacing.sm }}>
                {detail.pieces.map((piece, index) => (
                  <View
                    key={`${piece.label}-${index}`}
                    style={{
                      alignItems: 'center',
                      borderTopColor: theme.colors.border,
                      borderTopWidth: index === 0 ? 0 : 1,
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      paddingTop: index === 0 ? 0 : spacing.sm,
                    }}>
                    <AppText tone="muted" style={{ fontSize: 13 }}>{piece.label}</AppText>
                    <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs, flexShrink: 1 }}>
                      <AppText numberOfLines={1} style={{ flexShrink: 1, textAlign: 'right' }}>{piece.value}</AppText>
                      {piece.owned ? <AppIcon name="check-circle" color={theme.colors.mutedText} size={13} /> : null}
                    </View>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {detail?.stylingDirection ? (
            <View style={{ gap: spacing.xs }}>
              <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>Styling Direction</AppText>
              <AppText tone="muted">{detail.stylingDirection}</AppText>
            </View>
          ) : null}

          {detail?.fitNotes?.length ? (
            <View style={{ gap: spacing.xs }}>
              <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>Fit Notes</AppText>
              {detail.fitNotes.map((note) => (
                <AppText key={note} tone="muted">• {note}</AppText>
              ))}
            </View>
          ) : null}

          {actions?.length ? (
            <View style={{ gap: 2, marginTop: hasInfo ? spacing.xs : 0 }}>
              {hasInfo ? <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>Actions</AppText> : null}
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
                    {action.icon ? (
                      <AppIcon name={action.icon} size={18} color={action.destructive ? theme.colors.danger : theme.colors.text} />
                    ) : null}
                    <AppText style={action.destructive ? { color: theme.colors.danger } : undefined}>{action.label}</AppText>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>
      </Animated.View>
    </>
  );
}
