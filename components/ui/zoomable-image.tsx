import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { motion } from '@/constants/theme';
import { buildAuthenticatedImageSource } from '@/lib/api/authenticated-image-source';
import { computeDisplayBoxRect } from '@/lib/immersive-viewer-layout';

// ── Immersive Outfit Viewer's per-look gesture + display surface ───────────
//
// One instance of this per page in the horizontal paging ScrollView
// (components/ui/immersive-outfit-viewer.tsx). DESIGN.md's "Immersive
// Outfit Viewer" section: pinch to zoom, pan to explore while zoomed,
// double-tap to toggle fitted/enlarged, single tap to toggle chrome, swipe
// up/down (only at resting zoom) to reveal details or dismiss. Horizontal
// swipe-between-looks is handled by the PARENT's native ScrollView, not
// here -- this component only claims vertical drags (see panGesture's
// activeOffsetY/failOffsetX below) so the two never fight over the same
// gesture.
//
// Three nested layers, outer to inner:
//   1. The full-page hit area (fullWidth x fullHeight) -- the gesture
//      surface and the flat canvas-color fill. Never resizes.
//   2. The "display box" -- shrinks to sit between the header/footer when
//      chrome is visible, grows to fill layer 1 when chrome is hidden,
//      driven entirely by the shared `chromeProgress` value (0 = chrome
//      hidden/fullscreen, 1 = chrome visible/canvas-constrained) so it
//      animates in lockstep with the chrome fade with zero JS-thread work.
//   3. The gesture-transform layer -- pinch/pan/double-tap scale and
//      translate, composed multiplicatively on top of layer 2, completely
//      independent of it -- toggling chrome never touches these shared
//      values, so zoom/pan state is naturally preserved, never reset.
// No ambient blur/gradient layer -- a single flat canvas color only (see
// DESIGN.md's "Immersive Outfit Viewer" section: "no decorative gradients,
// no unnecessary blur effects").

const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
const ZOOM_ENGAGED_THRESHOLD = 1.05;
const SWIPE_UP_COMMIT_PX = 70;
const SWIPE_DOWN_VELOCITY = 200;

function clampTranslate(value: number, scaleValue: number, dimension: number) {
  'worklet';
  const maxOffset = (dimension * (scaleValue - 1)) / 2;
  return Math.min(maxOffset, Math.max(-maxOffset, value));
}

// A module-level worklet (not a closure over component state) so it can be
// called from inside any gesture-handler callback below -- Reduce Motion
// (a plain captured boolean, fine to pass into a worklet) swaps the
// natural spring settle for an immediate-but-not-abrupt timing instead of
// skipping the reset outright, since the reset is functional (undoing a
// gesture), not ambient motion.
function settle(sharedValue: SharedValue<number>, toValue: number, reduceMotion: boolean) {
  'worklet';
  if (reduceMotion) {
    sharedValue.value = withTiming(toValue, { duration: motion.duration.small });
  } else {
    sharedValue.value = withSpring(toValue, motion.spring.standard);
  }
}

type ZoomableImageProps = {
  uri: string;
  accessibilityLabel?: string;
  /** Only the currently-visible page should drive isZoomed upward / respond to double tap at a non-zero focal point -- an inactive page's gestures are disabled entirely via `enabled()` below. */
  active: boolean;
  onZoomChange?: (zoomed: boolean) => void;
  onSingleTap?: () => void;
  onSwipeUp?: () => void;
  onSwipeDown?: () => void;
  /** Fires the moment a pinch or pan gesture BEGINS (before any zoom threshold is crossed) — used only to cancel the zoom-gesture discovery hint the instant the user starts a real gesture of their own. Never affects the gesture itself. */
  onGestureBegin?: () => void;
  canvasColor: string;
  reduceMotionEnabled: boolean;
  /** The full page (gesture-surface) dimensions -- the viewer's measured window size, stable regardless of chrome visibility. */
  fullWidth: number;
  fullHeight: number;
  /** Measured header/footer heights (0 once a real measurement lands) -- the "display box" sits inset by these amounts when chrome is visible (chromeProgress -> 1) and ignores them when hidden (chromeProgress -> 0). */
  canvasTop: number;
  canvasBottomInset: number;
  /** Shared across every page by the parent -- 1 = chrome visible (canvas-constrained), 0 = chrome hidden (fullscreen). Drives the display box's size/position on the UI thread, in lockstep with the chrome opacity fade. */
  chromeProgress: SharedValue<number>;
  /** Accessible alternative to the horizontal swipe-between-looks gesture (DESIGN.md: "Provide accessible alternatives to all important gesture-based actions") -- omit either to hide that action at a list boundary. */
  onAccessibilityNext?: () => void;
  onAccessibilityPrevious?: () => void;
};

export function ZoomableImage({
  uri,
  accessibilityLabel,
  active,
  onZoomChange,
  onSingleTap,
  onSwipeUp,
  onSwipeDown,
  canvasColor,
  reduceMotionEnabled,
  fullWidth,
  fullHeight,
  canvasTop,
  canvasBottomInset,
  chromeProgress,
  onAccessibilityNext,
  onAccessibilityPrevious,
  onGestureBegin,
}: ZoomableImageProps) {
  const width = fullWidth;
  const height = fullHeight;
  const [isLoading, setIsLoading] = useState(true);
  const [isZoomed, setIsZoomed] = useState(false);

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);

  useAnimatedReaction(
    () => scale.value > ZOOM_ENGAGED_THRESHOLD,
    (zoomed, previous) => {
      if (zoomed !== previous) runOnJS(setIsZoomed)(zoomed);
    },
    [],
  );

  // Deliberately NOT depending on `onZoomChange` -- the parent passes a new
  // inline closure every render (`onZoomChange={(zoomed) =>
  // setPageZoomed(index, zoomed)}`), and `setPageZoomed`'s Set-rebuilding
  // updater always returns a new Set reference even when its contents are
  // unchanged, which always triggers a re-render -- so including it here
  // reran this effect on every single render, which called setPageZoomed
  // again, forever (a real "Maximum update depth exceeded" crash, caught
  // via on-device/simulator testing, not a hypothetical). Only `isZoomed`
  // actually changing should notify the parent; the effect always closes
  // over the current render's onZoomChange regardless of the dep array.
  useEffect(() => {
    onZoomChange?.(isZoomed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isZoomed]);

  // Returning from a different look resets zoom -- matching Apple Photos,
  // each look is examined fresh rather than remembering a stray zoom level.
  useEffect(() => {
    if (!active) {
      scale.value = 1;
      savedScale.value = 1;
      translateX.value = 0;
      translateY.value = 0;
      savedTranslateX.value = 0;
      savedTranslateY.value = 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const pinchGesture = useMemo(
    () =>
      Gesture.Pinch()
        .enabled(active)
        .onBegin(() => {
          if (onGestureBegin) runOnJS(onGestureBegin)();
        })
        .onUpdate((e) => {
          scale.value = Math.min(MAX_SCALE, Math.max(1, savedScale.value * e.scale));
        })
        .onEnd(() => {
          if (scale.value < ZOOM_ENGAGED_THRESHOLD) {
            settle(scale, 1, reduceMotionEnabled);
            settle(translateX, 0, reduceMotionEnabled);
            settle(translateY, 0, reduceMotionEnabled);
            savedScale.value = 1;
            savedTranslateX.value = 0;
            savedTranslateY.value = 0;
          } else {
            savedScale.value = scale.value;
          }
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [active, reduceMotionEnabled, onGestureBegin],
  );

  const panGesture = useMemo(() => {
    const gesture = Gesture.Pan()
      .enabled(active)
      .maxPointers(1)
      .onBegin(() => {
        if (onGestureBegin) runOnJS(onGestureBegin)();
      })
      .onUpdate((e) => {
        if (scale.value > ZOOM_ENGAGED_THRESHOLD) {
          translateX.value = clampTranslate(savedTranslateX.value + e.translationX, scale.value, width);
          translateY.value = clampTranslate(savedTranslateY.value + e.translationY, scale.value, height);
        } else {
          translateY.value = e.translationY * 0.5;
        }
      })
      .onEnd((e) => {
        if (scale.value > ZOOM_ENGAGED_THRESHOLD) {
          savedTranslateX.value = translateX.value;
          savedTranslateY.value = translateY.value;
          return;
        }
        const vertical = Math.abs(e.translationY) > Math.abs(e.translationX);
        const commitUp = vertical && e.translationY < -SWIPE_UP_COMMIT_PX;
        const commitDown = vertical && e.translationY > SWIPE_UP_COMMIT_PX && e.velocityY > SWIPE_DOWN_VELOCITY;
        if (commitUp && onSwipeUp) {
          translateY.value = withTiming(0, { duration: motion.duration.small });
          runOnJS(onSwipeUp)();
        } else if (commitDown && onSwipeDown) {
          runOnJS(onSwipeDown)();
        } else {
          settle(translateY, 0, reduceMotionEnabled);
        }
      });
    // Only claims the gesture once a drag is clearly vertical, and gives up
    // early on a horizontal one -- so the parent paging ScrollView (between
    // looks) is always free to win a horizontal swipe while this page is at
    // resting zoom. Once genuinely zoomed, both axes are needed to pan
    // around the enlarged image, so the directional lock is lifted.
    if (!isZoomed) {
      gesture.activeOffsetY([-10, 10]).failOffsetX([-18, 18]);
    }
    return gesture;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, isZoomed, width, height, onSwipeUp, onSwipeDown, reduceMotionEnabled, onGestureBegin]);

  const doubleTapGesture = useMemo(
    () =>
      Gesture.Tap()
        .enabled(active)
        .numberOfTaps(2)
        .onEnd((e) => {
          if (scale.value > ZOOM_ENGAGED_THRESHOLD) {
            settle(scale, 1, reduceMotionEnabled);
            savedScale.value = 1;
            settle(translateX, 0, reduceMotionEnabled);
            settle(translateY, 0, reduceMotionEnabled);
            savedTranslateX.value = 0;
            savedTranslateY.value = 0;
          } else {
            const offsetX = clampTranslate((width / 2 - e.x) * (DOUBLE_TAP_SCALE - 1), DOUBLE_TAP_SCALE, width);
            const offsetY = clampTranslate((height / 2 - e.y) * (DOUBLE_TAP_SCALE - 1), DOUBLE_TAP_SCALE, height);
            settle(scale, DOUBLE_TAP_SCALE, reduceMotionEnabled);
            savedScale.value = DOUBLE_TAP_SCALE;
            settle(translateX, offsetX, reduceMotionEnabled);
            settle(translateY, offsetY, reduceMotionEnabled);
            savedTranslateX.value = offsetX;
            savedTranslateY.value = offsetY;
          }
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [active, width, height, reduceMotionEnabled],
  );

  const singleTapGesture = useMemo(
    () =>
      Gesture.Tap()
        .enabled(active)
        .numberOfTaps(1)
        .onEnd(() => {
          if (onSingleTap) runOnJS(onSingleTap)();
        }),
    [active, onSingleTap],
  );

  const composedGesture = useMemo(
    () =>
      Gesture.Race(
        Gesture.Simultaneous(pinchGesture, panGesture),
        Gesture.Exclusive(doubleTapGesture, singleTapGesture),
      ),
    [pinchGesture, panGesture, doubleTapGesture, singleTapGesture],
  );

  // Layer 3 -- the user's own pinch/pan/double-tap transform. Untouched by
  // chrome visibility.
  const gestureAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  // Layer 2 -- the "display box": interpolates between the chrome-visible
  // (canvas-constrained) and chrome-hidden (fullscreen) rects as
  // `chromeProgress` animates, entirely on the UI thread. Width never
  // changes (header/footer are full-width rows, not side rails) -- only
  // top/height move, matching DESIGN.md's "Mode B... occupy the maximum
  // appropriate available canvas" without remounting or reloading the
  // image (the same <Image> stays mounted throughout; only its box resizes).
  const displayBoxAnimatedStyle = useAnimatedStyle(() => {
    const rect = computeDisplayBoxRect({
      chromeProgress: chromeProgress.value,
      fullWidth,
      fullHeight,
      canvasTop,
      canvasBottomInset,
    });
    return { position: 'absolute' as const, ...rect };
  });

  // Accessible alternative to the pinch/double-tap zoom gesture (DESIGN.md:
  // "Provide accessible alternatives to all important gesture-based
  // actions") -- VoiceOver users get the same fitted<->enlarged toggle as a
  // standard accessibility action rather than needing to perform a pinch.
  function toggleZoomForAccessibility() {
    if (scale.value > ZOOM_ENGAGED_THRESHOLD) {
      scale.value = withTiming(1, { duration: motion.duration.small });
      savedScale.value = 1;
      translateX.value = withTiming(0, { duration: motion.duration.small });
      translateY.value = withTiming(0, { duration: motion.duration.small });
      savedTranslateX.value = 0;
      savedTranslateY.value = 0;
    } else {
      scale.value = withTiming(DOUBLE_TAP_SCALE, { duration: motion.duration.small });
      savedScale.value = DOUBLE_TAP_SCALE;
    }
  }

  const accessibilityActions = [
    { name: 'activate', label: 'Toggle zoom' },
    ...(onAccessibilityNext ? [{ name: 'increment', label: 'Next look' }] : []),
    ...(onAccessibilityPrevious ? [{ name: 'decrement', label: 'Previous look' }] : []),
  ];

  function handleAccessibilityAction(event: { nativeEvent: { actionName: string } }) {
    if (event.nativeEvent.actionName === 'increment') onAccessibilityNext?.();
    else if (event.nativeEvent.actionName === 'decrement') onAccessibilityPrevious?.();
    else toggleZoomForAccessibility();
  }

  return (
    <GestureDetector gesture={composedGesture}>
      <Animated.View
        accessible
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="image"
        accessibilityActions={accessibilityActions}
        onAccessibilityAction={handleAccessibilityAction}
        style={[{ width: fullWidth, height: fullHeight, backgroundColor: canvasColor, overflow: 'hidden' }]}>
        <Animated.View style={displayBoxAnimatedStyle}>
          <Animated.View style={[StyleSheet.absoluteFill, gestureAnimatedStyle]}>
            <Image
              // Phase 01B: backend-hosted sketch URLs require auth — the helper
              // attaches the session Bearer <redacted> only for our own API URLs.
              source={buildAuthenticatedImageSource(uri)}
              contentFit="contain"
              style={StyleSheet.absoluteFill}
              transition={200}
              onLoadEnd={() => setIsLoading(false)}
            />
          </Animated.View>
        </Animated.View>
        {isLoading ? (
          <Animated.View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Animated.View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
              <VestureOrbit size="standard" />
            </Animated.View>
          </Animated.View>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}

/** Thin wrapper so callers don't each re-import AccessibilityInfo. */
export function useReduceMotionEnabled() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let isMounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (isMounted) setEnabled(value);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => setEnabled(value));
    return () => {
      isMounted = false;
      subscription.remove();
    };
  }, []);
  return enabled;
}
