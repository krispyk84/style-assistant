import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, View } from 'react-native';

import { motion, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useReduceMotionEnabled } from '@/hooks/use-reduce-motion';
import { COMPACT_NAV_BAR_LAYOUT, COMPACT_NAV_ENTER_OFFSET, COMPACT_NAV_ROW_LAYOUT } from '@/lib/compact-nav';

type CompactNavBarProps = {
  /** Driven by `useCompactNav()` (hooks/use-compact-nav.ts). */
  visible: boolean;
  /** The surface's essential controls — one row, no title competing with them. */
  children: ReactNode;
  /**
   * Extra top padding for a bar mounted ABOVE a safe-area boundary (e.g. as a
   * sibling of `AppScreen`, whose SafeAreaView pads its own content): pass
   * `useSafeAreaInsets().top` and the bar's fill covers the status-bar strip.
   * Omit (0) when the bar is already mounted inside the safe area.
   */
  topInset?: number;
  testID?: string;
};

/**
 * Compact persistent navigation (Project Swiss Package 01 — #25 Closet,
 * #56 Looks, #38 Item Detail). The large editorial header stays in the
 * scroll content and scrolls away exactly as before; once its controls
 * have left the viewport this bar fades in over the top of the scroll area
 * carrying only the essential controls. Never the whole oversized header.
 *
 * Mount it as an absolutely-positioned sibling AFTER the scroll view (it is
 * not part of the scroll content), inside a `flex: 1` container. Layout
 * contract (`lib/compact-nav.ts`): absolute, opaque `background` fill,
 * hairline bottom rule, no shadow. Motion: `motion.duration.crossfade`,
 * cubic-out in / ease-in-out out, a 6pt settle; Reduce Motion snaps.
 * Children unmount once the exit finishes, so a hidden bar is never in the
 * accessibility tree or the touch path.
 */
export function CompactNavBar({ visible, children, topInset = 0, testID = 'compact-nav-bar' }: CompactNavBarProps) {
  const { theme } = useTheme();
  const reduceMotion = useReduceMotionEnabled();
  const progress = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const [rendered, setRendered] = useState(visible);
  const visibleRef = useRef(visible);
  const isFirstRunRef = useRef(true);

  useEffect(() => {
    visibleRef.current = visible;
    if (isFirstRunRef.current) {
      isFirstRunRef.current = false;
      return;
    }
    if (visible) setRendered(true);
    if (reduceMotion) {
      progress.setValue(visible ? 1 : 0);
      if (!visible) setRendered(false);
      return;
    }
    Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: motion.duration.crossfade,
      easing: visible ? Easing.out(Easing.cubic) : Easing.inOut(Easing.ease),
      useNativeDriver: true,
    }).start(({ finished }) => {
      // Re-shown mid-exit: stay rendered.
      if (finished && !visibleRef.current) setRendered(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!rendered) return null;

  return (
    <Animated.View
      testID={testID}
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      style={{
        ...COMPACT_NAV_BAR_LAYOUT,
        backgroundColor: theme.colors.background,
        borderBottomColor: theme.colors.border,
        opacity: progress,
        paddingBottom: spacing.xs,
        paddingHorizontal: spacing.lg,
        paddingTop: topInset + spacing.xs,
        transform: [
          { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-COMPACT_NAV_ENTER_OFFSET, 0] }) },
        ],
        zIndex: 10,
      }}>
      <View style={COMPACT_NAV_ROW_LAYOUT}>{children}</View>
    </Animated.View>
  );
}
