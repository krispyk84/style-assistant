import { forwardRef, useRef, type ReactNode } from 'react';
import { Animated, Pressable, type GestureResponderEvent, type PressableProps, type StyleProp, type View, type ViewStyle } from 'react-native';

import { motion } from '@/constants/theme';

type PressableScaleProps = Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  /** Set false for a control whose hit area must stay visually fixed (press feedback is then opacity-only) -- most controls want the default. */
  scaleOnPress?: boolean;
};

/**
 * Vesture's standard touch-feedback wrapper (DESIGN.md's "Motion &
 * Interaction" section) -- every interactive control acknowledges a touch
 * immediately via a small opacity dip + scale (0.98, never an exaggerated
 * shrink), animated over `motion.duration.touch` (60-100ms) rather than
 * snapping instantly or not responding at all. Drop-in for a plain
 * `Pressable` whose `style` was a static object: the same style now lands
 * on the inner `Animated.View` this wraps, so background/radius/padding
 * are unaffected, only opacity/scale animate.
 *
 * Native `Animated` (not Reanimated) with `useNativeDriver: true` -- the
 * transform/opacity only touch the native thread, so this never does JS
 * work on the gesture-handling path itself.
 */
export const PressableScale = forwardRef<View, PressableScaleProps>(function PressableScale(
  { scaleOnPress = true, onPressIn, onPressOut, style, children, disabled, ...rest },
  ref
) {
  const anim = useRef(new Animated.Value(0)).current;

  function animateTo(toValue: number) {
    Animated.timing(anim, { toValue, duration: motion.duration.touch, useNativeDriver: true }).start();
  }

  return (
    <Pressable
      ref={ref}
      disabled={disabled}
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
              { scale: disabled ? 1 : anim.interpolate({ inputRange: [0, 1], outputRange: [1, scaleOnPress ? motion.press.scaleActive : 1] }) },
            ],
          },
        ]}>
        {children}
      </Animated.View>
    </Pressable>
  );
});
