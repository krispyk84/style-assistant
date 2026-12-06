import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, StyleSheet, useWindowDimensions } from 'react-native';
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

// ── Immersive Outfit Viewer's per-look gesture surface ──────────────────────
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
  canvasColor: string;
  reduceMotionEnabled: boolean;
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
  onAccessibilityNext,
  onAccessibilityPrevious,
}: ZoomableImageProps) {
  const { width, height } = useWindowDimensions();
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

  useEffect(() => {
    onZoomChange?.(isZoomed);
  }, [isZoomed, onZoomChange]);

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
    [active, reduceMotionEnabled],
  );

  const panGesture = useMemo(() => {
    const gesture = Gesture.Pan()
      .enabled(active)
      .maxPointers(1)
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
  }, [active, isZoomed, width, height, onSwipeUp, onSwipeDown, reduceMotionEnabled]);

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

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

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
        style={[StyleSheet.absoluteFill, { backgroundColor: canvasColor, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }]}>
        {/* Ambient background -- a heavily blurred, full-bleed echo of the
            same illustration, filling the canvas completely behind it. The
            foreground below is still an untouched, uncropped `contain` fit
            (the full subject, head to shoe soles, is never cropped) -- this
            layer only softens the plain canvas bands a narrower/taller
            image leaves above and below it on a typical phone's taller
            aspect ratio, so the transition from "real illustration" to
            "empty canvas" reads as one continuous, seamless surface (the
            brief's own "match the surrounding canvas to the illustration
            background... creating a seamless visual presentation") instead
            of a hard edge that reads as the image stopping short. Static
            and non-interactive -- it never zooms/pans with the gesture
            surface above it. */}
        <Image
          source={{ uri }}
          contentFit="cover"
          blurRadius={60}
          style={[StyleSheet.absoluteFill, { opacity: 0.5 }]}
          pointerEvents="none"
        />
        <Animated.View style={[{ width, height }, animatedStyle]}>
          <Image
            source={{ uri }}
            contentFit="contain"
            style={StyleSheet.absoluteFill}
            transition={200}
            onLoadEnd={() => setIsLoading(false)}
          />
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
