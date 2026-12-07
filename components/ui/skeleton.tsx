import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, View, type DimensionValue } from 'react-native';

import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

const PULSE_MS = 1000;
const MIN_OPACITY = 0.6;

/**
 * A neutral placeholder matching the dimensions of the content it stands
 * in for (DESIGN.md's "Motion, Loading & Progress" section) -- used for
 * image-led, known-shape content (the Closet grid, Lookbook rows) instead
 * of a spinner or message panel, so nothing shifts when the real content
 * arrives. An exceptionally subtle opacity breathe, never a shimmer sweep
 * or animated gradient -- reduce-motion collapses it to fully static.
 */
export function SkeletonBlock({
  width,
  height,
  borderRadius = radius.none,
  style,
}: {
  width: DimensionValue;
  /** Omit when `style` provides an `aspectRatio` instead of a fixed height. */
  height?: DimensionValue;
  borderRadius?: number;
  style?: object;
}) {
  const { theme } = useTheme();
  const [reduceMotion, setReduceMotion] = useState(false);
  const opacity = useRef(new Animated.Value(1)).current;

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
    if (reduceMotion) {
      opacity.setValue(1);
      return;
    }
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: MIN_OPACITY, duration: PULSE_MS, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: PULSE_MS, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    );
    animation.start();
    return () => animation.stop();
  }, [reduceMotion, opacity]);

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          backgroundColor: theme.colors.subtleSurface,
          borderRadius,
          height,
          opacity,
          width,
        },
        style,
      ]}
    />
  );
}

/** Image-proportioned placeholder matching the Lookbook's outfit-card silhouette (DESIGN.md's loading hierarchy: "Lookbook loading -> image-proportioned skeleton placeholders") -- a header line, a 2:3 image block, a title line. Renders `count` of them, stacked. */
export function SkeletonOutfitCards({ count = 2 }: { count?: number }) {
  return (
    <View style={{ gap: spacing.lg }}>
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={{ gap: spacing.md }}>
          <SkeletonBlock width={120} height={14} />
          <SkeletonBlock width="100%" style={{ aspectRatio: 2 / 3 }} />
          <SkeletonBlock width="60%" height={18} />
        </View>
      ))}
    </View>
  );
}
