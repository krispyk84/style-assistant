import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Text } from 'react-native';

import { fontFamilies } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

const PULSE_MS = 1800;
const MIN_OPACITY = 0.35;

/**
 * Vesture's branded full-screen loading treatment (DESIGN.md's "Motion,
 * Loading & Progress" section) -- for application initialization only
 * (BrandSplash), not a general-purpose spinner. The lettering is static;
 * only the vermilion period breathes (opacity pulse), so the mark itself
 * never moves, scales, or bounces. No spinner beneath it -- the pulse
 * alone is the loading signal, deliberately quieter than Orbit.
 */
export function VestureSignature({ size = 32 }: { size?: number }) {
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
        Animated.timing(opacity, { toValue: MIN_OPACITY, duration: PULSE_MS / 2, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: PULSE_MS / 2, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    );
    animation.start();
    return () => animation.stop();
  }, [reduceMotion, opacity]);

  return (
    <Text
      accessibilityLabel="Loading Vesture"
      style={{
        color: theme.colors.text,
        fontFamily: fontFamilies.medium,
        fontSize: size,
        letterSpacing: size * 0.02,
      }}>
      vesture
      <Animated.Text style={{ color: theme.colors.brandAccent, opacity }}>.</Animated.Text>
    </Text>
  );
}
