import { useEffect, useRef } from 'react';
import { Animated, Easing, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';

import { motion, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useReduceMotionEnabled } from '@/hooks/use-reduce-motion';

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
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  // The shared hook, not a second copy of the AccessibilityInfo listener
  // (02C: this component duplicated it alongside PressableScale and
  // VestureOrbit).
  const reduceMotion = useReduceMotionEnabled();
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduceMotion) {
      opacity.setValue(1);
      return;
    }
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: motion.loading.minOpacity,
          duration: motion.duration.breathe / 2,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: motion.duration.breathe / 2,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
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

/**
 * A grid-shaped skeleton -- rows of tile blocks with caption lines,
 * matching a grid tile's own aspect ratio and radius so nothing shifts
 * when the real thumbnails land. One shared composition instead of each
 * grid screen hand-building its own rows (02C: the Closet gallery's
 * inline rows are the first consumer). The tile + caption shape is the
 * Closet grid's; a grid with a different tile shape passes its own
 * `tileAspectRatio` rather than forking the composition.
 */
export function SkeletonGrid({
  columns = 3,
  rows = 2,
  cellWidth,
  tileAspectRatio = 3 / 4,
}: {
  columns?: number;
  rows?: number;
  cellWidth: number;
  /** width / height of a tile (Closet: 3/4). */
  tileAspectRatio?: number;
}) {
  return (
    <View style={{ gap: spacing.sm }}>
      {Array.from({ length: rows }).map((_, row) => (
        <View key={row} style={{ flexDirection: 'row', gap: spacing.sm }}>
          {Array.from({ length: columns }).map((_, col) => (
            <View key={col} style={{ gap: spacing.xs }}>
              <SkeletonBlock width={cellWidth} height={cellWidth / tileAspectRatio} borderRadius={radius.md} />
              <SkeletonBlock width={cellWidth * 0.75} height={11} borderRadius={radius.sm} />
              <SkeletonBlock width={cellWidth * 0.45} height={11} borderRadius={radius.sm} />
            </View>
          ))}
        </View>
      ))}
    </View>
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
