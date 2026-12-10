import { Animated, Easing, View } from 'react-native';
import { useEffect, useRef, useState } from 'react';

import { motion, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { useReduceMotionEnabled } from '@/hooks/use-reduce-motion';

const INSET = 3;
/** The 44pt touch-target floor -- a segmented control is a row of buttons, not a decorative strip (02C: was 42). */
const CONTROL_HEIGHT = 44;

type SegmentedControlProps<T extends string> = {
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  /** Optional display labels mapping raw option values to human-readable strings (sentence case). Falls back to replacing hyphens with spaces. */
  displayLabels?: Record<string, string>;
  /**
   * Optional leading icon per option (16pt, in the label's colour). The
   * Closet pilot dropped segment icons because there was no slot; a
   * two-option control whose labels are near-synonyms ("Saved" /
   * "History") reads faster with one. Omit for text-only segments.
   */
  icons?: Partial<Record<T, AppIconName>>;
};

export function SegmentedControl<T extends string>({ options, value, onChange, displayLabels, icons }: SegmentedControlProps<T>) {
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

      {/* Floating selected pill — absolutely positioned, pointer-events disabled so taps reach segments.
          No shadow: the pill already separates from the track by background
          colour (surface/card vs subtleSurface); the elevation was
          decorative, and decorative elevation is off the table (02C). */}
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
          }}
        />
      )}

      {options.map((option) => {
        const isActive = option === value;
        const icon = icons?.[option];
        const labelColor = isActive ? theme.colors.text : theme.colors.subtleText;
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
              flexDirection: 'row',
              gap: spacing.xs,
              justifyContent: 'center',
            }}>
            {icon ? <AppIcon name={icon} size={16} color={labelColor} /> : null}
            <AppText
              variant="label"
              numberOfLines={1}
              style={{ color: labelColor }}>
              {displayLabels?.[option] ?? option.replaceAll('-', ' ')}
            </AppText>
          </PressableScale>
        );
      })}
    </View>
  );
}
