import { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';

import { useTheme } from '@/contexts/theme-context';
import { useReduceMotionEnabled } from '@/hooks/use-reduce-motion';

export type VestureOrbitSize = 'small' | 'standard' | 'large';

const SIZES: Record<VestureOrbitSize, number> = {
  small: 16,
  standard: 24,
  large: 40,
};

const TRACK_STROKE_WIDTH = 1;
const REVOLUTION_MS = 1500;

/**
 * Vesture's branded loading indicator -- DESIGN.md's "Motion, Loading &
 * Progress" section. A thin neutral track with a single Swiss Vermilion
 * dot traveling clockwise at a constant linear speed, deliberately evoking
 * a Swiss railway clock's second hand (and the same vermilion as the
 * wordmark's period) rather than a generic spinner. No gradients, shadows,
 * glow, or trailing particles -- precision through restraint.
 *
 * Pure geometry built from plain `View`s (a ring via `borderWidth` +
 * `borderRadius`, a dot via a small filled circle) rotated with the core
 * `Animated` API -- deliberately not `react-native-svg`, which this
 * project's vitest setup can't transform (every existing SVG-based
 * component, e.g. AppIcon, is always mocked at the test boundary; Orbit is
 * used inside widely-shared primitives like PrimaryButton that aren't
 * reliably mocked everywhere, so it needs to actually run under test).
 * Fully offline, no GIF/video/rasterized asset, themes correctly in
 * light/dark.
 */
export function VestureOrbit({
  size = 'standard',
  color,
  accessibilityLabel = 'Loading',
}: {
  size?: VestureOrbitSize;
  /** Overrides the dot's themed brandAccent color -- e.g. monochromatic inside a button, per DESIGN.md's rule that ordinary buttons stay monochromatic. */
  color?: string;
  /**
   * What VoiceOver announces. Defaults to "Loading"; a caller that knows
   * what's in flight passes the specific work ("Generating sketch",
   * "Saving outfit") so the spinner says what it is, not just that
   * something is happening.
   */
  accessibilityLabel?: string;
}) {
  const { theme } = useTheme();
  const diameter = SIZES[size];
  const dotDiameter = Math.min(6, Math.max(4, diameter * 0.2));
  const trackDiameter = diameter - dotDiameter;
  // The shared hook, not a second copy of the AccessibilityInfo listener
  // (02C: this component duplicated it alongside PressableScale).
  const reduceMotion = useReduceMotionEnabled();
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) return;
    spin.setValue(0);
    const animation = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: REVOLUTION_MS,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    animation.start();
    return () => animation.stop();
  }, [reduceMotion, spin]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      style={{ height: diameter, width: diameter }}>
      <Animated.View style={reduceMotion ? undefined : { height: diameter, width: diameter, transform: [{ rotate }] }}>
        {/* Track — a perfect ring, visually identical under rotation */}
        <View
          style={{
            borderColor: theme.colors.border,
            borderRadius: trackDiameter / 2,
            borderWidth: TRACK_STROKE_WIDTH,
            height: trackDiameter,
            left: dotDiameter / 2,
            position: 'absolute',
            top: dotDiameter / 2,
            width: trackDiameter,
          }}
        />
        {/* Dot — sits on the track at 12 o'clock; the rotation above carries it around */}
        <View
          style={{
            backgroundColor: color ?? theme.colors.brandAccent,
            borderRadius: dotDiameter / 2,
            height: dotDiameter,
            left: (diameter - dotDiameter) / 2,
            position: 'absolute',
            top: 0,
            width: dotDiameter,
          }}
        />
      </Animated.View>
    </View>
  );
}
