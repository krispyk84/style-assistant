import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import {
  ImmersiveViewerDetailSheet,
  type ImmersiveViewerAction,
  type ImmersiveViewerDetail,
} from '@/components/ui/immersive-viewer-detail-sheet';
import { useReduceMotionEnabled, ZoomableImage } from '@/components/ui/zoomable-image';
import { motion, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { hapticSwipeDiscard, hapticSwipeLike } from '@/lib/haptics';

// ── Vesture's Immersive Outfit Viewer ────────────────────────────────────────
//
// DESIGN.md's "Immersive Outfit Viewer" section. One reusable full-screen
// component, opened via contexts/immersive-viewer-context.tsx's
// useImmersiveViewer() hook from anywhere a complete outfit illustration is
// shown (Home, Looks/Lookbook, Week, Travel Planner, Results/tier detail).
// Entrance/exit is a coordinated fade+scale crossfade (core Animated, same
// family as every other sheet in the app) rather than a literal measured-
// rect shared-element morph -- per the brief's own explicit fallback
// ("reliability and fluidity take precedence over animation complexity"),
// matching the precedent already set for Home's carousel/navigation work.
// Pinch/pan/double-tap/single-tap live in ZoomableImage (Reanimated +
// react-native-gesture-handler, the first real use of either in this
// gesture-driven way, both already installed deps); horizontal swipe
// between looks is the ScrollView's native paging, deliberately NOT a
// hand-rolled gesture, so it never fights ZoomableImage's own vertical pan.

export type ImmersiveViewerLook = {
  /** Stable key -- a requestId, tier slug, day key, etc. */
  id: string;
  imageUrl: string;
  /** VoiceOver description of the illustration itself -- falls back to detail?.title, then a generic label. */
  accessibilityLabel?: string;
  detail?: ImmersiveViewerDetail;
  actions?: ImmersiveViewerAction[];
  isFavourite?: boolean;
  onToggleFavourite?: () => void;
};

export type { ImmersiveViewerAction, ImmersiveViewerDetail, ImmersiveViewerDetailPiece } from '@/components/ui/immersive-viewer-detail-sheet';

type Props = {
  looks: ImmersiveViewerLook[];
  initialIndex: number;
  onClose: () => void;
  onIndexChange?: (index: number) => void;
};

function CircleButton({
  icon,
  onPress,
  accessibilityLabel,
  filled = false,
}: {
  icon: AppIconName;
  onPress: () => void;
  accessibilityLabel: string;
  filled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={8}
      onPress={onPress}
      style={{
        alignItems: 'center',
        backgroundColor: 'rgba(0,0,0,0.38)',
        borderRadius: 999,
        height: 36,
        justifyContent: 'center',
        width: 36,
      }}>
      <AppIcon name={icon} color="#FFFFFF" size={16} strokeWidth={filled ? 0 : 1.4} />
    </Pressable>
  );
}

export function ImmersiveOutfitViewer({ looks, initialIndex, onClose, onIndexChange }: Props) {
  const { theme } = useTheme();
  const { width, height } = useWindowDimensions();
  const reduceMotionEnabled = useReduceMotionEnabled();

  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [detailVisible, setDetailVisible] = useState(false);
  const [zoomedPages, setZoomedPages] = useState<Set<number>>(new Set());

  const scrollRef = useRef<ScrollView>(null);
  const modalOpacity = useRef(new Animated.Value(0)).current;
  const modalScale = useRef(new Animated.Value(reduceMotionEnabled ? 1 : 0.94)).current;
  const chromeOpacity = useRef(new Animated.Value(1)).current;

  const currentLook = looks[currentIndex];
  const isAnyZoomed = zoomedPages.size > 0;

  // Entrance -- a coordinated fade+scale "bloom" (see header comment).
  useEffect(() => {
    Animated.parallel([
      Animated.timing(modalOpacity, { toValue: 1, duration: reduceMotionEnabled ? motion.duration.crossfade : motion.duration.detail, useNativeDriver: true }),
      Animated.timing(modalScale, {
        toValue: 1,
        duration: motion.duration.detail,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleClose = useCallback(() => {
    Animated.parallel([
      Animated.timing(modalOpacity, { toValue: 0, duration: motion.duration.crossfade, useNativeDriver: true }),
      Animated.timing(modalScale, {
        toValue: reduceMotionEnabled ? 1 : 0.94,
        duration: motion.duration.crossfade,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) onClose();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, reduceMotionEnabled]);

  function toggleChrome() {
    if (detailVisible) return; // the sheet owns chrome visibility while open
    setChromeVisible((visible) => {
      const next = !visible;
      Animated.timing(chromeOpacity, { toValue: next ? 1 : 0, duration: motion.duration.small, useNativeDriver: true }).start();
      return next;
    });
  }

  function goToIndex(index: number, options?: { animated?: boolean }) {
    const clamped = Math.max(0, Math.min(looks.length - 1, index));
    if (clamped === currentIndex) return;
    scrollRef.current?.scrollTo({ x: clamped * width, animated: options?.animated ?? true });
    setCurrentIndex(clamped);
    onIndexChange?.(clamped);
  }

  function handleMomentumScrollEnd(e: NativeSyntheticEvent<NativeScrollEvent>) {
    if (width <= 0) return;
    const index = Math.round(e.nativeEvent.contentOffset.x / width);
    if (index !== currentIndex) {
      setCurrentIndex(index);
      onIndexChange?.(index);
      // A commit-feeling haptic for the deliberate "I've moved to a
      // different look" moment -- reusing the existing swipe vocabulary
      // (lib/haptics.ts) rather than inventing a new call.
      if (index > currentIndex) void hapticSwipeLike();
      else void hapticSwipeDiscard();
    }
  }

  function setPageZoomed(index: number, zoomed: boolean) {
    setZoomedPages((current) => {
      const next = new Set(current);
      if (zoomed) next.add(index);
      else next.delete(index);
      return next;
    });
  }

  if (!currentLook) return null;

  const positionLabel = looks.length > 1
    ? `${String(currentIndex + 1).padStart(2, '0')} / ${String(looks.length).padStart(2, '0')}`
    : null;

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={handleClose}>
      {/* RN's Modal renders into its own native host -- react-native-gesture-handler
          needs its own root INSIDE that host; the app's outer root doesn't cover it. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: theme.colors.viewerCanvas, opacity: modalOpacity, transform: [{ scale: modalScale }] },
          ]}>
          <ScrollView
            ref={scrollRef}
            horizontal
            pagingEnabled
            scrollEnabled={!isAnyZoomed}
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={handleMomentumScrollEnd}
            contentOffset={{ x: initialIndex * width, y: 0 }}
            style={StyleSheet.absoluteFill}>
            {looks.map((look, index) => (
              <View key={look.id} style={{ width, height }}>
                <ZoomableImage
                  uri={look.imageUrl}
                  accessibilityLabel={look.accessibilityLabel ?? look.detail?.title ?? 'Outfit illustration'}
                  active={index === currentIndex}
                  canvasColor={theme.colors.viewerCanvas}
                  reduceMotionEnabled={reduceMotionEnabled}
                  onZoomChange={(zoomed) => setPageZoomed(index, zoomed)}
                  onSingleTap={toggleChrome}
                  onSwipeUp={() => setDetailVisible(true)}
                  onSwipeDown={handleClose}
                  onAccessibilityNext={index < looks.length - 1 ? () => goToIndex(index + 1) : undefined}
                  onAccessibilityPrevious={index > 0 ? () => goToIndex(index - 1) : undefined}
                />
              </View>
            ))}
          </ScrollView>

          <Animated.View
            pointerEvents={chromeVisible ? 'box-none' : 'none'}
            style={[StyleSheet.absoluteFill, { opacity: chromeOpacity }]}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: spacing.md,
                paddingTop: spacing.xl,
              }}>
              <CircleButton icon="close" accessibilityLabel="Close" onPress={handleClose} />
              {positionLabel ? (
                <View
                  accessibilityLabel={`Look ${currentIndex + 1} of ${looks.length}`}
                  style={{ backgroundColor: 'rgba(0,0,0,0.38)', borderRadius: 999, paddingHorizontal: spacing.sm, paddingVertical: 4 }}>
                  <AppText style={{ color: '#FFFFFF', fontSize: 12 }}>{positionLabel}</AppText>
                </View>
              ) : (
                <View />
              )}
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                {currentLook.onToggleFavourite ? (
                  <CircleButton
                    icon={currentLook.isFavourite ? 'bookmark-filled' : 'bookmark'}
                    filled={currentLook.isFavourite}
                    accessibilityLabel={currentLook.isFavourite ? 'Remove from favourites' : 'Add to favourites'}
                    onPress={currentLook.onToggleFavourite}
                  />
                ) : null}
                {currentLook.detail || currentLook.actions?.length ? (
                  <CircleButton icon="more-horizontal" accessibilityLabel="More" onPress={() => setDetailVisible(true)} />
                ) : null}
              </View>
            </View>

            {currentLook.detail || currentLook.actions?.length ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Show outfit details and actions"
                onPress={() => setDetailVisible(true)}
                style={{ position: 'absolute', bottom: spacing.xl, left: 0, right: 0, alignItems: 'center', paddingVertical: spacing.sm }}>
                <View style={{ backgroundColor: 'rgba(0,0,0,0.3)', borderRadius: 999, height: 4, width: 36 }} />
              </Pressable>
            ) : null}
          </Animated.View>

          {detailVisible ? (
            <ImmersiveViewerDetailSheet
              detail={currentLook.detail}
              actions={currentLook.actions}
              onClose={() => setDetailVisible(false)}
            />
          ) : null}
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}
