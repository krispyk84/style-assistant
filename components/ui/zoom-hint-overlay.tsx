import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import {
  ZOOM_HINT_CANCEL_FADE_MS,
  ZOOM_HINT_FADE_IN_MS,
  ZOOM_HINT_FADE_OUT_MS,
  ZOOM_HINT_HOLD_MS,
  ZOOM_HINT_REDUCED_MOTION_FADE_IN_MS,
  ZOOM_HINT_REDUCED_MOTION_FADE_OUT_MS,
  ZOOM_HINT_REDUCED_MOTION_HOLD_MS,
  ZOOM_HINT_TRAVEL_MS,
} from '@/lib/zoom-hint-timing';
export { ZOOM_HINT_TOTAL_DURATION_MS } from '@/lib/zoom-hint-timing';

// ── Pinch-to-zoom gesture-discovery hint ─────────────────────────────────────
//
// DESIGN.md's "Immersive Outfit Viewer" → "Gesture discoverability" section.
// Two short diagonal arrows near the illustration's optical center, close
// together, that move apart along the same diagonal axis and fade away —
// a wordless demonstration of "this image can be pinched open." Purely
// decorative: `pointerEvents="none"` on every layer, drives nothing but its
// own opacity/position, never touches the real image or its gesture
// handling. UI-thread-driven (Reanimated `withTiming`/`withSequence`/
// `withDelay`) rather than the core `Animated` API this file's sibling
// components use elsewhere — a continuous decorative overlay is exactly
// Reanimated's own sweet spot, and it's already a dependency via
// ZoomableImage.
//
// WHY the display box's own center, not image-content math: `contentFit=
// "contain"` always centers its scaled content within its box, on both
// axes, regardless of the image's aspect ratio relative to the box's — so
// the box's geometric center IS the illustration's optical center by
// construction. No natural-image-dimension lookup is needed to get this
// right; the caller just passes the same header/footer-aware box it
// already measures for ZoomableImage itself (see immersive-outfit-viewer.tsx).

const ARROW_SIZE = 32; // pt — within the 28-36pt spec range
const STROKE_WIDTH = 2.25; // pt — within the 2-2.5pt spec range
const OUTLINE_STROKE_WIDTH = STROKE_WIDTH + 1.5; // a subtle contrasting halo, not a border/badge
const INITIAL_SEPARATION = 16; // pt between the two arrow tips at rest
const OUTWARD_TRAVEL = 28; // pt — within the 24-32pt spec range
const PEAK_OPACITY = 0.95; // within the 90-100% spec range — clearly visible, still a hint, not a solid mark
const DIAGONAL = Math.SQRT1_2; // cos(45°) === sin(45°)

const SHAFT_PATH = 'M7 25 L25 7';
const HEAD_PATH = 'M14 7 L25 7 L25 18';

type Props = {
  /** Set true once (per viewer session, after the entrance transition has settled) to start the animation. The component plays exactly once per mount — a parent never needs to reset this back to false mid-play. */
  play: boolean;
  /** Set true the instant the user begins any real gesture — fades the hint out immediately rather than finishing its sequence. */
  cancelled: boolean;
  /** The illustration's own display box, in the same coordinate space the overlay is absolutely positioned within. */
  centerX: number;
  centerY: number;
  reduceMotionEnabled: boolean;
  /** White by default — see outlineColor below for how it stays visible over a light illustration. */
  color?: string;
  /** A thin, subtle dark halo drawn behind the white stroke — not a border, card, or shadow, just enough contrast to keep white arrows legible over Vesture Editorial Realism's near-white studio backdrop. */
  outlineColor?: string;
};

function ArrowGlyph({ color, outlineColor, rotationDeg }: { color: string; outlineColor: string; rotationDeg: number }) {
  return (
    <View style={{ height: ARROW_SIZE, transform: [{ rotate: `${rotationDeg}deg` }], width: ARROW_SIZE }}>
      <Svg viewBox={`0 0 ${ARROW_SIZE} ${ARROW_SIZE}`} width={ARROW_SIZE} height={ARROW_SIZE} fill="none">
        {/* Outline pass first (wider, behind) — subtle contrast only, never a heavy shadow/border/container. */}
        <Path d={SHAFT_PATH} stroke={outlineColor} strokeWidth={OUTLINE_STROKE_WIDTH} strokeLinecap="round" strokeOpacity={0.4} />
        <Path d={HEAD_PATH} stroke={outlineColor} strokeWidth={OUTLINE_STROKE_WIDTH} strokeLinecap="round" strokeLinejoin="round" strokeOpacity={0.4} />
        {/* The visible white arrow, on top */}
        <Path d={SHAFT_PATH} stroke={color} strokeWidth={STROKE_WIDTH} strokeLinecap="round" />
        <Path d={HEAD_PATH} stroke={color} strokeWidth={STROKE_WIDTH} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

export function ZoomHintOverlay({ play, cancelled, centerX, centerY, reduceMotionEnabled, color = '#FFFFFF', outlineColor = '#1C1C1E' }: Props) {
  const opacity = useSharedValue(0);
  const travel = useSharedValue(0);

  useEffect(() => {
    if (!play) return;
    if (reduceMotionEnabled) {
      // Reduce Motion: a brief static affordance, no movement — the arrows
      // appear already at their outward resting position and simply fade
      // in then out (DESIGN.md: "omit the animated hint or use a brief
      // static zoom affordance with a simple opacity transition").
      travel.value = 1;
      opacity.value = withSequence(
        withTiming(PEAK_OPACITY, { duration: ZOOM_HINT_REDUCED_MOTION_FADE_IN_MS }),
        withDelay(ZOOM_HINT_REDUCED_MOTION_HOLD_MS, withTiming(0, { duration: ZOOM_HINT_REDUCED_MOTION_FADE_OUT_MS })),
      );
      return;
    }
    opacity.value = withSequence(
      withTiming(PEAK_OPACITY, { duration: ZOOM_HINT_FADE_IN_MS, easing: Easing.out(Easing.quad) }),
      withDelay(ZOOM_HINT_TRAVEL_MS + ZOOM_HINT_HOLD_MS, withTiming(0, { duration: ZOOM_HINT_FADE_OUT_MS, easing: Easing.in(Easing.quad) })),
    );
    travel.value = withDelay(ZOOM_HINT_FADE_IN_MS, withTiming(1, { duration: ZOOM_HINT_TRAVEL_MS, easing: Easing.out(Easing.cubic) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play, reduceMotionEnabled]);

  useEffect(() => {
    if (cancelled) {
      opacity.value = withTiming(0, { duration: ZOOM_HINT_CANCEL_FADE_MS });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cancelled]);

  const arrowAStyle = useAnimatedStyle(() => {
    const dist = INITIAL_SEPARATION / 2 + travel.value * OUTWARD_TRAVEL;
    return {
      opacity: opacity.value,
      position: 'absolute' as const,
      transform: [
        { translateX: centerX + dist * DIAGONAL - ARROW_SIZE / 2 },
        { translateY: centerY - dist * DIAGONAL - ARROW_SIZE / 2 },
      ],
    };
  });

  const arrowBStyle = useAnimatedStyle(() => {
    const dist = INITIAL_SEPARATION / 2 + travel.value * OUTWARD_TRAVEL;
    return {
      opacity: opacity.value,
      position: 'absolute' as const,
      transform: [
        { translateX: centerX - dist * DIAGONAL - ARROW_SIZE / 2 },
        { translateY: centerY + dist * DIAGONAL - ARROW_SIZE / 2 },
      ],
    };
  });

  if (!play) return null;

  return (
    <View pointerEvents="none" style={{ bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 }}>
      <Animated.View style={arrowAStyle}>
        <ArrowGlyph color={color} outlineColor={outlineColor} rotationDeg={0} />
      </Animated.View>
      <Animated.View style={arrowBStyle}>
        <ArrowGlyph color={color} outlineColor={outlineColor} rotationDeg={180} />
      </Animated.View>
    </View>
  );
}
