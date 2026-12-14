import { useCallback, useRef, useState } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

import { nextCompactNavVisible } from '@/lib/compact-nav';

type UseCompactNavOptions = {
  /**
   * Distance (pt) between the top of the scroll content and the parent the
   * measured header block is laid out in — e.g. a content container's
   * `paddingTop`. `onLayout`'s `y` is relative to the immediate parent, so
   * this lifts the measurement into scroll-content coordinates.
   */
  contentTopOffset?: number;
};

/**
 * Scroll-driven visibility for `CompactNavBar` (components/ui/compact-nav-bar.tsx)
 * — the one shared mechanism behind the compact persistent navigation on
 * Closet, Looks and Item Detail (Project Swiss Package 01).
 *
 * Wire `onHeaderLayout` to the View wrapping the expanded header's controls,
 * and `onScroll` (or `reportOffset`, for a screen that already owns a scroll
 * handler) to the scroll view. `visible` flips only when the decision
 * actually changes, so a 16ms scroll stream causes at most one re-render
 * per crossing — never one per frame.
 */
export function useCompactNav({ contentTopOffset = 0 }: UseCompactNavOptions = {}) {
  const [visible, setVisible] = useState(false);
  const visibleRef = useRef(false);
  const thresholdRef = useRef(0);
  const lastOffsetRef = useRef(0);

  const apply = useCallback((next: boolean) => {
    if (next === visibleRef.current) return;
    visibleRef.current = next;
    setVisible(next);
  }, []);

  const reportOffset = useCallback(
    (offsetY: number) => {
      lastOffsetRef.current = offsetY;
      apply(nextCompactNavVisible(visibleRef.current, offsetY, thresholdRef.current));
    },
    [apply],
  );

  const onHeaderLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { y, height } = e.nativeEvent.layout;
      thresholdRef.current = contentTopOffset + y + height;
      // The header can change height under a resting scroll position (a
      // count line appearing, a bulk banner replacing the wardrobe row) —
      // re-evaluate against the last known offset rather than waiting for
      // the next scroll event.
      apply(nextCompactNavVisible(visibleRef.current, lastOffsetRef.current, thresholdRef.current));
    },
    [apply, contentTopOffset],
  );

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => reportOffset(e.nativeEvent.contentOffset.y),
    [reportOffset],
  );

  /** Hide immediately and forget the last offset — for a scroll view that is being replaced (e.g. the Closet grid swapping to search results). */
  const reset = useCallback(() => {
    lastOffsetRef.current = 0;
    apply(false);
  }, [apply]);

  return { visible, onScroll, reportOffset, onHeaderLayout, reset };
}
