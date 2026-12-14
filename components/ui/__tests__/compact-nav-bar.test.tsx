// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

import { motion } from '@/constants/theme';

// Project Swiss Package 01 — CompactNavBar's presentation contract: hidden
// bars are absent (not just transparent), motion uses tokens only, Reduce
// Motion snaps, and a bar above a safe-area boundary pads by the inset.

type Recorded = { toValue: number; duration?: number; cb?: (r: { finished: boolean }) => void };

const state = vi.hoisted(() => ({
  reduceMotion: false,
  timings: [] as Recorded[],
  setValues: [] as number[],
  lastStyle: null as Record<string, any> | null,
  lastProps: null as Record<string, any> | null,
}));

vi.mock('react-native', () => {
  class Value {
    constructor(_v: number) {}
    setValue(v: number) {
      state.setValues.push(v);
    }
    interpolate() {
      return 0;
    }
  }
  return {
    Animated: {
      Value,
      timing: (_value: unknown, config: { toValue: number; duration?: number }) => ({
        start: (cb?: (r: { finished: boolean }) => void) => {
          state.timings.push({ toValue: config.toValue, duration: config.duration, cb });
        },
      }),
      View: (props: any) => {
        state.lastStyle = props.style;
        state.lastProps = props;
        return <div data-testid={props.testID}>{props.children}</div>;
      },
    },
    Easing: { out: (f: unknown) => f, inOut: (f: unknown) => f, cubic: () => 0, ease: () => 0 },
    View: (props: any) => <div>{props.children}</div>,
  };
});
vi.mock('@/contexts/theme-context', async () => {
  const { lightTheme: t } = await import('@/constants/themes');
  return { useTheme: () => ({ theme: t }) };
});
vi.mock('@/hooks/use-reduce-motion', () => ({ useReduceMotionEnabled: () => state.reduceMotion }));

const { CompactNavBar } = await import('@/components/ui/compact-nav-bar');
const { lightTheme } = await import('@/constants/themes');

afterEach(() => {
  cleanup();
  state.reduceMotion = false;
  state.timings = [];
  state.setValues = [];
  state.lastStyle = null;
  state.lastProps = null;
});

const motionDurations = new Set<number>(Object.values(motion.duration));

function bar(visible: boolean, topInset?: number) {
  return (
    <CompactNavBar visible={visible} topInset={topInset}>
      <span>controls</span>
    </CompactNavBar>
  );
}

describe('CompactNavBar', () => {
  it('renders nothing while hidden — no ghost controls in the touch path or VoiceOver', () => {
    const { queryByText } = render(bar(false));
    expect(queryByText('controls')).toBeNull();
  });

  it('fades in on a motion-token duration and is interactive once shown', () => {
    const { queryByText, rerender } = render(bar(false));
    rerender(bar(true));
    expect(queryByText('controls')).not.toBeNull();
    const enter = state.timings.at(-1)!;
    expect(enter.toValue).toBe(1);
    expect(motionDurations.has(enter.duration!)).toBe(true);
    expect(state.lastProps!.pointerEvents).toBe('auto');
    expect(state.lastProps!.accessibilityElementsHidden).toBe(false);
  });

  it('plays the exit before unmounting, and is inert while leaving', () => {
    const { queryByText, rerender } = render(bar(false));
    rerender(bar(true));
    rerender(bar(false));
    expect(queryByText('controls')).not.toBeNull();
    expect(state.lastProps!.pointerEvents).toBe('none');
    expect(state.lastProps!.accessibilityElementsHidden).toBe(true);
    const exit = state.timings.at(-1)!;
    expect(exit.toValue).toBe(0);
    expect(motionDurations.has(exit.duration!)).toBe(true);
    act(() => exit.cb?.({ finished: true }));
    expect(queryByText('controls')).toBeNull();
  });

  it('stays rendered when re-shown mid-exit', () => {
    const { queryByText, rerender } = render(bar(false));
    rerender(bar(true));
    rerender(bar(false));
    const exit = state.timings.at(-1)!;
    rerender(bar(true));
    act(() => exit.cb?.({ finished: false }));
    expect(queryByText('controls')).not.toBeNull();
  });

  it('under Reduce Motion, snaps instead of animating', () => {
    state.reduceMotion = true;
    const { queryByText, rerender } = render(bar(false));
    rerender(bar(true));
    expect(state.timings).toHaveLength(0);
    expect(state.setValues).toContain(1);
    rerender(bar(false));
    expect(queryByText('controls')).toBeNull();
  });

  it('is an opaque, hairline-ruled overlay on the theme background, padded by an optional top inset', () => {
    const { rerender } = render(bar(true, 59));
    rerender(bar(true, 59));
    expect(state.lastStyle).toMatchObject({
      position: 'absolute',
      top: 0,
      backgroundColor: lightTheme.colors.background,
      borderBottomColor: lightTheme.colors.border,
      borderBottomWidth: 1,
    });
    expect(state.lastStyle!.paddingTop).toBeGreaterThan(59);
    expect(state.lastStyle!.shadowOpacity).toBeUndefined();
    expect(state.lastStyle!.elevation).toBeUndefined();
  });
});
