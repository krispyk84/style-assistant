import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * The OS Reduce Motion setting, live (DESIGN.md's "Vesture Motion &
 * Interaction" → Accessibility). Starts `false` until the async query
 * resolves, then tracks `reduceMotionChanged` for the component's lifetime.
 *
 * Lives in `hooks/` (not inside `zoomable-image.tsx`, where it was first
 * written) so a lightweight primitive like `PressableScale` can read it
 * without importing Reanimated/gesture-handler. `zoomable-image.tsx`
 * re-exports it under the same name, so its existing importers are
 * unchanged.
 */
export function useReduceMotionEnabled() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let isMounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (isMounted) setEnabled(value);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => {
      if (isMounted) setEnabled(value);
    });
    return () => {
      isMounted = false;
      subscription.remove();
    };
  }, []);
  return enabled;
}
