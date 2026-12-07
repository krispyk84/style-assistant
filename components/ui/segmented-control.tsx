import { Animated, Easing, View } from 'react-native';
import { useEffect, useRef, useState } from 'react';

import { motion, radius } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { useReduceMotionEnabled } from '@/hooks/use-reduce-motion';

const INSET = 3;
const CONTROL_HEIGHT = 42;

type SegmentedControlProps<T extends string> = {
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  /** Optional display labels mapping raw option values to human-readable strings (sentence case). Falls back to replacing hyphens with spaces. */
  displayLabels?: Record<string, string>;
};

export function SegmentedControl<T extends string>({ options, value, onChange, displayLabels }: SegmentedControlProps<T>) {
  const { theme } = useTheme();
  const [containerWidth, setContainerWidth] = useState(0);
  const activeIndex = Math.max(0, options.indexOf(value));
  const pillWidth = containerWidth > 0 ? (containerWidth - INSET * 2) / options.length : 0;
  const translateX = useRef(new Animated.Value(0)).current;
  const hasInitialized = useRef(false);
  const reduceMotion = useReduceMotionEnabled();

  useEffect(() => {
    if (pillWidth === 0) return;
    const toValue = activeIndex * pillWidth;
    // First layout and Reduce Motion both place the pill instantly -- the
    // selected label's colour change still communicates the new selection.
    if (!hasInitialized.current || reduceMotion) {
      translateX.setValue(toValue);
      hasInitialized.current = true;
      return;
    }
    // DESIGN.md's timing table: a segmented control's pill is a `selection`
    // transition (180ms), decelerating into place -- no spring overshoot.
    Animated.timing(translateX, {
      toValue,
      duration: motion.duration.selection,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [activeIndex, pillWidth, reduceMotion, translateX]);

  const pillBackground = theme.dark ? theme.colors.card : theme.colors.surface;

  return (
    <View
      onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
      style={{
        backgroundColor: theme.colors.subtleSurface,
        borderRadius: radius.sm,
        flexDirection: 'row',
        height: CONTROL_HEIGHT,
        padding: INSET,
      }}>

      {/* Floating selected pill — absolutely positioned, pointer-events disabled so taps reach segments */}
      {pillWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={{
            backgroundColor: pillBackground,
            borderRadius: radius.sm,
            bottom: INSET,
            left: INSET,
            position: 'absolute',
            top: INSET,
            transform: [{ translateX }],
            width: pillWidth,
            shadowColor: '#000000',
            shadowOffset: { width: 0, height: 1 },
            shadowOpacity: theme.dark ? 0.28 : 0.10,
            shadowRadius: 3,
            elevation: 2,
          }}
        />
      )}

      {options.map((option) => {
        const isActive = option === value;
        return (
          // Opacity-only press feedback: a segment must not change size inside
          // a fixed track, and the sliding pill is the selection feedback.
          <PressableScale
            key={option}
            scaleOnPress={false}
            accessibilityRole="button"
            accessibilityState={{ selected: isActive }}
            onPress={() => onChange(option)}
            containerStyle={{ flex: 1, zIndex: 1 }}
            style={{
              alignItems: 'center',
              flex: 1,
              justifyContent: 'center',
            }}>
            <AppText
              variant="label"
              numberOfLines={1}
              style={{ color: isActive ? theme.colors.text : theme.colors.subtleText }}>
              {displayLabels?.[option] ?? option.replaceAll('-', ' ')}
            </AppText>
          </PressableScale>
        );
      })}
    </View>
  );
}
