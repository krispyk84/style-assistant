// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';

import { motion } from '@/constants/theme';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// DESIGN.md's Vesture Motion & Interaction → Accessibility: Reduce Motion is
// "built into the shared primitives themselves, not left to each call site
// to remember." PressableScale is the shared touch-feedback primitive, so
// under Reduce Motion it must (a) drop the scale entirely and (b) apply the
// opacity dip instantly (setValue) instead of animating it over time. The
// default path must keep the timed `motion.duration.touch` animation.
//
// `react-native` is replaced with a minimal recording stand-in: Animated
// values record setValue/timing calls and `interpolate` returns its config,
// so the test can read the exact output ranges the component asked for.

const state = vi.hoisted(() => ({
  reduceMotion: false,
  timingCalls: [] as { toValue: number; duration: number }[],
  setValueCalls: [] as number[],
  lastAnimatedStyle: null as unknown,
  lastPressableStyle: null as unknown,
}));

vi.mock('react-native', () => {
  class Value {
    setValue(v: number) {
      state.setValueCalls.push(v);
    }
    interpolate(config: { inputRange: number[]; outputRange: number[] }) {
      return { __interpolation: config };
    }
  }
  return {
    AccessibilityInfo: {
      isReduceMotionEnabled: () => Promise.resolve(state.reduceMotion),
      addEventListener: () => ({ remove: () => undefined }),
    },
    Animated: {
      Value,
      timing: (_value: unknown, config: { toValue: number; duration: number }) => ({
        start: () => {
          state.timingCalls.push({ toValue: config.toValue, duration: config.duration });
        },
      }),
      View: (props: { style?: unknown; children?: unknown }) => {
        state.lastAnimatedStyle = props.style;
        return <div>{props.children as any}</div>;
      },
    },
    Pressable: (props: {
      children?: unknown;
      style?: unknown;
      onPressIn?: (e: unknown) => void;
      onPressOut?: (e: unknown) => void;
      onPress?: () => void;
      disabled?: boolean;
    }) => {
      state.lastPressableStyle = props.style;
      return (
        <button
          data-testid="pressable"
          // aria-disabled, not disabled: jsdom swallows events on a disabled
          // <button>, which would make the "doesn't animate while disabled"
          // test pass vacuously instead of exercising the component's guard.
          aria-disabled={props.disabled}
          onMouseDown={() => props.onPressIn?.({})}
          onMouseUp={() => props.onPressOut?.({})}
          onClick={props.onPress}>
          {props.children as any}
        </button>
      );
    },
  };
});

const { PressableScale } = await import('@/components/ui/pressable-scale');

type Interp = { __interpolation: { outputRange: number[] } };

function feedbackStyle() {
  const styles = state.lastAnimatedStyle as unknown[];
  return styles[styles.length - 1] as { opacity: Interp | undefined; transform: { scale: Interp | number }[] };
}

async function renderSettled(ui: Parameters<typeof render>[0]) {
  const result = render(ui);
  // Let the isReduceMotionEnabled() promise resolve and re-render.
  await act(async () => {
    await Promise.resolve();
  });
  return result;
}

beforeEach(() => {
  state.reduceMotion = false;
  state.timingCalls = [];
  state.setValueCalls = [];
  state.lastAnimatedStyle = null;
  state.lastPressableStyle = null;
});

afterEach(() => {
  cleanup();
});

describe('PressableScale — default motion', () => {
  it('animates press-in/out over motion.duration.touch with the standard scale and opacity', async () => {
    const { getByTestId } = await renderSettled(<PressableScale onPress={() => undefined}>x</PressableScale>);

    fireEvent.mouseDown(getByTestId('pressable'));
    fireEvent.mouseUp(getByTestId('pressable'));

    expect(state.timingCalls).toEqual([
      { toValue: 1, duration: motion.duration.touch },
      { toValue: 0, duration: motion.duration.touch },
    ]);
    expect(state.setValueCalls).toEqual([]);

    const style = feedbackStyle();
    expect((style.transform[0].scale as Interp).__interpolation.outputRange).toEqual([1, motion.press.scaleActive]);
    expect(style.opacity!.__interpolation.outputRange).toEqual([1, motion.press.opacityActive]);
  });

  it('scaleOnPress={false} keeps opacity feedback but no scale', async () => {
    await renderSettled(<PressableScale scaleOnPress={false}>x</PressableScale>);
    const style = feedbackStyle();
    expect((style.transform[0].scale as Interp).__interpolation.outputRange).toEqual([1, 1]);
    expect(style.opacity!.__interpolation.outputRange).toEqual([1, motion.press.opacityActive]);
  });
});

describe('PressableScale — Reduce Motion', () => {
  it('drops the scale entirely and applies the opacity dip instantly (no timed animation)', async () => {
    state.reduceMotion = true;
    const { getByTestId } = await renderSettled(<PressableScale onPress={() => undefined}>x</PressableScale>);

    const style = feedbackStyle();
    expect((style.transform[0].scale as Interp).__interpolation.outputRange).toEqual([1, 1]);
    // The touch is still acknowledged -- opacity feedback survives Reduce Motion.
    expect(style.opacity!.__interpolation.outputRange).toEqual([1, motion.press.opacityActive]);

    fireEvent.mouseDown(getByTestId('pressable'));
    fireEvent.mouseUp(getByTestId('pressable'));

    expect(state.timingCalls).toEqual([]);
    expect(state.setValueCalls).toEqual([1, 0]);
  });

  it('still forwards onPressIn/onPressOut to the caller', async () => {
    state.reduceMotion = true;
    const onPressIn = vi.fn();
    const onPressOut = vi.fn();
    const { getByTestId } = await renderSettled(
      <PressableScale onPressIn={onPressIn} onPressOut={onPressOut}>x</PressableScale>,
    );
    fireEvent.mouseDown(getByTestId('pressable'));
    fireEvent.mouseUp(getByTestId('pressable'));
    expect(onPressIn).toHaveBeenCalledTimes(1);
    expect(onPressOut).toHaveBeenCalledTimes(1);
  });
});

describe('PressableScale — disabled and layout', () => {
  it('does not animate while disabled', async () => {
    const onPressIn = vi.fn();
    const { getByTestId } = await renderSettled(<PressableScale disabled onPressIn={onPressIn}>x</PressableScale>);
    fireEvent.mouseDown(getByTestId('pressable'));
    // The event really reached the component (caller's handler ran)...
    expect(onPressIn).toHaveBeenCalledTimes(1);
    // ...but the component's own guard skipped the feedback animation.
    expect(state.timingCalls).toEqual([]);
    expect(state.setValueCalls).toEqual([]);
    const style = feedbackStyle();
    expect(style.opacity).toBeUndefined();
    expect(style.transform[0].scale).toBe(1);
  });

  it('puts containerStyle on the outer Pressable and style on the animated inner view', async () => {
    await renderSettled(
      <PressableScale containerStyle={{ flex: 1 }} style={{ padding: 4 }}>
        x
      </PressableScale>,
    );
    expect(state.lastPressableStyle).toEqual({ flex: 1 });
    expect((state.lastAnimatedStyle as unknown[])[0]).toEqual({ padding: 4 });
  });
});
