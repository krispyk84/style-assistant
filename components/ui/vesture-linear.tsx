import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, View, type LayoutChangeEvent } from 'react-native';

import { motion } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

const TRACK_HEIGHT = 2;
const INDETERMINATE_SEGMENT_FRACTION = 0.3;
const SWEEP_MS = 1300;

/**
 * Vesture's horizontal progress indicator (DESIGN.md's "Motion, Loading &
 * Progress" section) -- a thin neutral track, a crisp vermilion fill,
 * almost no corner rounding (a deliberate departure from the rest of the
 * app's pill-shaped progress bars -- this one reads as a precise
 * measurement, not a soft chrome element). Determinate when real progress
 * is known; indeterminate (a short segment sweeping the track) when it
 * isn't. Never fabricates a percentage -- callers only ever pass a real
 * 0-1 value or omit it.
 */
export function VestureLinear({ progress }: { progress?: number }) {
  const { theme } = useTheme();
  const [trackWidth, setTrackWidth] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const sweep = useRef(new Animated.Value(0)).current;
  const fillWidth = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) setReduceMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (progress === undefined) return;
    Animated.timing(fillWidth, {
      toValue: Math.min(1, Math.max(0, progress)),
      duration: motion.duration.expand,
      easing: Easing.out(Easing.ease),
      useNativeDriver: false, // animates `width`, not transform -- can't use the native driver
    }).start();
  }, [progress, fillWidth]);

  useEffect(() => {
    if (progress !== undefined || reduceMotion) return;
    sweep.setValue(0);
    const animation = Animated.loop(
      Animated.timing(sweep, { toValue: 1, duration: SWEEP_MS, easing: Easing.inOut(Easing.ease), useNativeDriver: true })
    );
    animation.start();
    return () => animation.stop();
  }, [progress, reduceMotion, sweep]);

  function handleLayout(e: LayoutChangeEvent) {
    setTrackWidth(e.nativeEvent.layout.width);
  }

  const segmentWidth = trackWidth * INDETERMINATE_SEGMENT_FRACTION;
  const translateX = sweep.interpolate({
    inputRange: [0, 1],
    outputRange: [-segmentWidth, trackWidth],
  });

  return (
    <View
      onLayout={handleLayout}
      accessibilityRole="progressbar"
      accessibilityValue={progress !== undefined ? { min: 0, max: 100, now: Math.round(progress * 100) } : undefined}
      style={{
        backgroundColor: theme.colors.border,
        borderRadius: 1,
        height: TRACK_HEIGHT,
        overflow: 'hidden',
        width: '100%',
      }}>
      {progress !== undefined ? (
        <Animated.View
          style={{
            backgroundColor: theme.colors.brandAccent,
            height: '100%',
            width: fillWidth.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
          }}
        />
      ) : trackWidth > 0 ? (
        <Animated.View
          style={{
            backgroundColor: theme.colors.brandAccent,
            height: '100%',
            position: 'absolute',
            width: reduceMotion ? trackWidth * INDETERMINATE_SEGMENT_FRACTION : segmentWidth,
            left: 0,
            transform: reduceMotion ? undefined : [{ translateX }],
          }}
        />
      ) : null}
    </View>
  );
}
