import { forwardRef, useRef, type ReactNode } from 'react';
import { Animated, Pressable, type GestureResponderEvent, type PressableProps, type StyleProp, type View, type ViewStyle } from 'react-native';

import { motion } from '@/constants/theme';
import { useReduceMotionEnabled } from '@/hooks/use-reduce-motion';

type PressableScaleProps = Omit<PressableProps, 'style' | 'children'> & {
  /** Visual style -- lands on the inner `Animated.View` (background, radius, padding, inner layout). */
  style?: StyleProp<ViewStyle>;
  /**
   * Layout style for the outer `Pressable` itself -- use for how the control
   * sits in its PARENT (`flex: 1` in a row, `zIndex`, `alignSelf`). Kept
   * separate from `style` so parent-facing layout never shares a node with
   * the animated opacity/transform (see DESIGN.md's Week row contract).
   */
  containerStyle?: StyleProp<ViewStyle>;
  children?: ReactNode;
  /** Set false for a control whose hit area must stay visually fixed (press feedback is then opacity-only) -- most controls want the default. */
  scaleOnPress?: boolean;
};

/**
 * Vesture's standard touch-feedback wrapper (DESIGN.md's "Vesture Motion &
 * Interaction" → "Interactive component hierarchy") -- acknowledges a touch
 * immediately via a small opacity dip + scale (0.98, never an exaggerated
 * shrink), animated over `motion.duration.touch`. Drop-in for a plain
 * `Pressable` whose `style` was a static object: the same style lands on
 * the inner `Animated.View`, so background/radius/padding are unaffected,
 * only opacity/scale animate.
 *
 * Reduce Motion: the scale is dropped entirely and the opacity dip is
 * applied instantly (`setValue`, no timing) -- the touch is still
 * acknowledged, just without movement. Same pattern as `VestureOrbit`.
 *
 * Native `Animated` (not Reanimated) with `useNativeDriver: true` -- the
 * transform/opacity only touch the native thread, so this never does JS
 * work on the gesture-handling path itself.
 */
export const PressableScale = forwardRef<View, PressableScaleProps>(function PressableScale(
  { scaleOnPress = true, onPressIn, onPressOut, style, containerStyle, children, disabled, ...rest },
  ref
) {
  const anim = useRef(new Animated.Value(0)).current;
  const reduceMotion = useReduceMotionEnabled();
  const shouldScale = scaleOnPress && !reduceMotion;

  function animateTo(toValue: number) {
    if (reduceMotion) {
      anim.setValue(toValue);
      return;
    }
    Animated.timing(anim, { toValue, duration: motion.duration.touch, useNativeDriver: true }).start();
  }

  return (
    <Pressable
      ref={ref}
      disabled={disabled}
      style={containerStyle}
      onPressIn={(e: GestureResponderEvent) => {
        if (!disabled) animateTo(1);
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        if (!disabled) animateTo(0);
        onPressOut?.(e);
      }}
      {...rest}>
      <Animated.View
        style={[
          style,
          {
            opacity: disabled ? undefined : anim.interpolate({ inputRange: [0, 1], outputRange: [1, motion.press.opacityActive] }),
            transform: [
              { scale: disabled ? 1 : anim.interpolate({ inputRange: [0, 1], outputRange: [1, shouldScale ? motion.press.scaleActive : 1] }) },
            ],
          },
        ]}>
        {children}
      </Animated.View>
    </Pressable>
  );
});
