// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';

import { motion, radius } from '@/constants/theme';
import { lightTheme } from '@/constants/themes';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// Pins BottomSheetModal's Phase 02A presentation contract (DESIGN.md →
// Navigation architecture → Presentation patterns, Component anatomy →
// Sheets): tap-outside dismiss (the old backdrop was pointerEvents="none"),
// a drag handle with distance/velocity drag-to-dismiss, radius.lg (not 28),
// safe-area insets read inside a nested SafeAreaProvider, iOS keyboard
// avoidance, motion tokens only, Reduce Motion (no slide), and an exit
// animation that finishes before unmount / onDismissed.
//
// `react-native` is a minimal recording stand-in: Animated calls are
// recorded, and parallel().start callbacks are held so a test can finish
// (or interrupt) an animation explicitly.

type Recorded = { value: { id: string }; toValue: number; duration?: number; kind: 'timing' | 'spring'; config: any };

const state = vi.hoisted(() => ({
  reduceMotion: false,
  animations: [] as Recorded[],
  setValues: [] as { id: string; v: number }[],
  parallelCallbacks: [] as ((r: { finished: boolean }) => void)[],
  springStarts: 0,
  styles: {} as Record<string, any>,
  kavProps: null as any,
  panConfig: null as any,
  valueCount: 0,
  // testIDs of the views the PanResponder's handlers were spread onto.
  panOwners: [] as string[],
}));

// Sentinel standing in for the PanResponder's panHandlers, so the test can
// see exactly which view they were spread onto.
const PAN_SENTINEL = vi.hoisted(() => () => true);

vi.mock('react-native', () => {
  class Value {
    id: string;
    constructor(_v: number) {
      state.valueCount += 1;
      this.id = `v${state.valueCount}`;
    }
    setValue(v: number) {
      state.setValues.push({ id: this.id, v });
    }
  }
  const anim = (kind: 'timing' | 'spring') => (value: { id: string }, config: any) => {
    const rec: Recorded = { value, toValue: config.toValue, duration: config.duration, kind, config };
    return {
      rec,
      start: () => {
        state.animations.push(rec);
        if (kind === 'spring') state.springStarts += 1;
      },
    };
  };
  const host = (tag: string) => (props: any) => {
    if (props.testID) state.styles[props.testID] = props.style;
    if (props.onMoveShouldSetResponder === PAN_SENTINEL) state.panOwners.push(props.testID ?? `(untagged ${tag})`);
    return (
      <div data-testid={props.testID} data-tag={tag}>
        {props.children}
      </div>
    );
  };
  return {
    AccessibilityInfo: {
      isReduceMotionEnabled: () => Promise.resolve(false),
      addEventListener: () => ({ remove: () => undefined }),
    },
    Animated: {
      Value,
      timing: anim('timing'),
      spring: anim('spring'),
      parallel: (items: { rec: Recorded }[]) => ({
        start: (cb?: (r: { finished: boolean }) => void) => {
          items.forEach((i) => state.animations.push(i.rec));
          if (cb) state.parallelCallbacks.push(cb);
        },
      }),
      View: host('Animated.View'),
    },
    Easing: {
      out: (f: unknown) => f,
      inOut: (f: unknown) => f,
      cubic: () => 0,
      ease: () => 0,
    },
    KeyboardAvoidingView: (props: any) => {
      state.kavProps = props;
      return <div data-tag="kav">{props.children}</div>;
    },
    Modal: (props: any) => <div data-testid="modal">{props.children}</div>,
    PanResponder: {
      create: (config: any) => {
        state.panConfig = config;
        return { panHandlers: { onMoveShouldSetResponder: PAN_SENTINEL } };
      },
    },
    Platform: { OS: 'ios' },
    Pressable: (props: any) => (
      <button data-testid={props.testID} aria-label={props.accessibilityLabel} onClick={props.onPress}>
        {props.children}
      </button>
    ),
    View: host('View'),
    useWindowDimensions: () => ({ height: 800, width: 400 }),
  };
});

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: (props: any) => <div data-testid="safe-area-provider">{props.children}</div>,
  useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }),
}));
vi.mock('@/contexts/theme-context', async () => {
  const { lightTheme: t } = await import('@/constants/themes');
  return { useTheme: () => ({ theme: t }) };
});
vi.mock('@/hooks/use-reduce-motion', () => ({ useReduceMotionEnabled: () => state.reduceMotion }));

const { BottomSheetModal } = await import('@/components/ui/bottom-sheet-modal');

afterEach(() => {
  cleanup();
  state.reduceMotion = false;
  state.animations = [];
  state.setValues = [];
  state.parallelCallbacks = [];
  state.springStarts = 0;
  state.styles = {};
  state.kavProps = null;
  state.panConfig = null;
  state.panOwners = [];
});

const motionDurations = new Set<number>(Object.values(motion.duration));

function sheet(props: Partial<React.ComponentProps<typeof BottomSheetModal>> = {}) {
  return (
    <BottomSheetModal visible onClose={() => undefined} {...props}>
      <span>content</span>
    </BottomSheetModal>
  );
}

describe('BottomSheetModal — presentation contract', () => {
  it('renders nothing while hidden', () => {
    const { queryByTestId } = render(sheet({ visible: false }));
    expect(queryByTestId('modal')).toBeNull();
  });

  it('closes on a backdrop tap (tap-outside dismiss)', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(sheet({ onClose }));
    fireEvent.click(getByTestId('bottom-sheet-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('uses the surface fill, radius.lg top corners and the overlay-backed backdrop', () => {
    render(sheet());
    const surface = state.styles['bottom-sheet-surface'];
    expect(surface.borderTopLeftRadius).toBe(radius.lg);
    expect(surface.borderTopRightRadius).toBe(radius.lg);
    expect(surface.backgroundColor).toBe(lightTheme.colors.surface);
  });

  it('reads insets inside its own nested SafeAreaProvider (bottom inset + top guard)', () => {
    const { getByTestId } = render(sheet());
    expect(getByTestId('safe-area-provider')).toBeTruthy();
    expect(state.styles['bottom-sheet-surface'].paddingBottom).toBe(34);
    expect(state.kavProps.style.paddingTop).toBe(59);
  });

  it('avoids the keyboard on iOS and lets taps above the sheet reach the backdrop', () => {
    render(sheet());
    expect(state.kavProps.behavior).toBe('padding');
    expect(state.kavProps.pointerEvents).toBe('box-none');
  });

  it('shows a drag handle by default, and hides it on request', () => {
    const { queryByTestId, rerender } = render(sheet());
    expect(queryByTestId('bottom-sheet-handle')).not.toBeNull();
    rerender(sheet({ showHandle: false }));
    expect(queryByTestId('bottom-sheet-handle')).toBeNull();
  });

  it('slides in over motion.duration.modal, using only motion-token durations', () => {
    render(sheet());
    const slide = state.animations.find((a) => a.kind === 'timing' && a.toValue === 0);
    expect(slide?.duration).toBe(motion.duration.modal);
    for (const a of state.animations) {
      if (a.duration !== undefined) expect(motionDurations.has(a.duration)).toBe(true);
    }
  });

  it('under Reduce Motion, places the sheet instantly and crossfades instead of sliding', () => {
    state.reduceMotion = true;
    render(sheet());
    expect(state.setValues.some((s) => s.v === 0)).toBe(true);
    const timings = state.animations.filter((a) => a.kind === 'timing');
    expect(timings.length).toBeGreaterThan(0);
    for (const t of timings) {
      expect(t.toValue).toBe(1); // opacity only — nothing travels to translateY 0
      expect(t.duration).toBe(motion.duration.crossfade);
    }
  });

  it('drag-to-dismiss: a long drag closes, a short slow one springs back on motion.spring.standard', () => {
    const onClose = vi.fn();
    render(sheet({ onClose }));
    state.panConfig.onPanResponderRelease({}, { dy: 20, vy: 0.1 });
    expect(onClose).not.toHaveBeenCalled();
    const spring = state.animations.find((a) => a.kind === 'spring');
    expect(spring?.toValue).toBe(0);
    expect(spring?.config).toMatchObject(motion.spring.standard);

    state.panConfig.onPanResponderRelease({}, { dy: motion.swipeCommitThreshold + 10, vy: 0 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // Project Swiss Package 01 / finding #37 (part b) regression pins. The
  // review saw a scroll gesture "near the drag handle" dismiss the category
  // sheet. In code, drag-to-dismiss is attached to the handle strip ONLY —
  // never to the surface or the content — so a gesture that starts inside
  // the sheet's content can never be claimed by the dismiss responder. A
  // gesture starting ON the handle strip is a deliberate drag. These pins
  // keep that true; whether the review's gesture actually started on the
  // handle (Appium targeting) still needs native-touch reproduction.
  it('drag-to-dismiss lives on the handle only — never on the surface or the content (#37b)', () => {
    render(sheet());
    expect(state.panOwners).toEqual(['bottom-sheet-handle']);
  });

  it('with the handle hidden, nothing in the sheet can drag-dismiss it', () => {
    render(sheet({ showHandle: false }));
    expect(state.panOwners).toEqual([]);
  });

  it('only a real downward drag is claimed — an upward or sideways swipe from the handle is not (#37b)', () => {
    render(sheet());
    const claim = state.panConfig.onMoveShouldSetPanResponder;
    expect(claim({}, { dy: -60, dx: 0 })).toBe(false);
    expect(claim({}, { dy: 4, dx: 0 })).toBe(false);
    expect(claim({}, { dy: 20, dx: 40 })).toBe(false);
    expect(claim({}, { dy: 20, dx: 2 })).toBe(true);
  });

  it('plays the exit animation before unmounting, then fires onDismissed', () => {
    const onDismissed = vi.fn();
    const { queryByTestId, rerender } = render(sheet({ onDismissed }));
    state.parallelCallbacks = [];
    rerender(sheet({ visible: false, onDismissed }));
    // Still mounted while the exit animation runs (no content flash).
    expect(queryByTestId('modal')).not.toBeNull();
    expect(onDismissed).not.toHaveBeenCalled();
    act(() => state.parallelCallbacks.at(-1)!({ finished: true }));
    expect(queryByTestId('modal')).toBeNull();
    expect(onDismissed).toHaveBeenCalledTimes(1);
  });

  it('stays mounted when re-opened mid-exit', () => {
    const onDismissed = vi.fn();
    const { queryByTestId, rerender } = render(sheet({ onDismissed }));
    state.parallelCallbacks = [];
    rerender(sheet({ visible: false, onDismissed }));
    const exitDone = state.parallelCallbacks.at(-1)!;
    rerender(sheet({ visible: true, onDismissed }));
    act(() => exitDone({ finished: false }));
    expect(queryByTestId('modal')).not.toBeNull();
    expect(onDismissed).not.toHaveBeenCalled();
  });
});
