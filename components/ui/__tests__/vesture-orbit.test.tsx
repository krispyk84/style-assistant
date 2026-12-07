// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
// The 02C refinement made VestureOrbit's accessibility label configurable
// (it was hardcoded to "Loading" for every spinner in the app, so
// VoiceOver announced the same word whether the app was generating a
// sketch or saving an outfit) and moved its reduce-motion listener onto
// the shared useReduceMotionEnabled hook (it duplicated the
// AccessibilityInfo listener PressableScale already owned). This pins the
// label default/override and that Reduce Motion still stops the spin.

const state = vi.hoisted(() => ({
  reduceMotion: false,
  outerProps: null as any,
  animatedStyle: null as unknown,
}));

vi.mock('react-native', () => {
  class Value {
    setValue(_v: number) {}
    interpolate(config: { inputRange: number[]; outputRange: string[] }) {
      return { __interpolation: config };
    }
  }
  return {
    Animated: {
      Value,
      timing: () => ({ start: () => undefined, stop: () => undefined }),
      loop: (anim: { start: () => void; stop: () => void }) => anim,
      View: (props: { style?: unknown; children?: unknown }) => {
        state.animatedStyle = props.style;
        return <div>{props.children as any}</div>;
      },
    },
    Easing: { linear: (t: number) => t },
    View: (props: { children?: unknown; accessibilityRole?: string; accessibilityLabel?: string }) => {
      // Only the outer progressbar carries a role; the track/dot Views
      // must not overwrite it.
      if (props.accessibilityRole) state.outerProps = props;
      return <div>{props.children as any}</div>;
    },
  };
});
vi.mock('@/contexts/theme-context', async () => {
  const { lightTheme } = await import('@/constants/themes');
  return { useTheme: () => ({ theme: lightTheme }) };
});
vi.mock('@/hooks/use-reduce-motion', () => ({
  useReduceMotionEnabled: () => state.reduceMotion,
}));

const { VestureOrbit } = await import('@/components/ui/vesture-orbit');

beforeEach(() => {
  state.reduceMotion = false;
  state.outerProps = null;
  state.animatedStyle = null;
});

afterEach(() => {
  cleanup();
});

describe('VestureOrbit accessibility label (02C)', () => {
  it('announces as a progressbar labelled "Loading" by default', () => {
    render(<VestureOrbit />);
    expect(state.outerProps.accessibilityRole).toBe('progressbar');
    expect(state.outerProps.accessibilityLabel).toBe('Loading');
  });

  it('uses a caller-supplied label for specific work', () => {
    render(<VestureOrbit accessibilityLabel="Generating sketch" />);
    expect(state.outerProps.accessibilityLabel).toBe('Generating sketch');
  });

  it('stops the spin under Reduce Motion (shared hook)', async () => {
    state.reduceMotion = true;
    render(<VestureOrbit />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(state.animatedStyle).toBeUndefined();
  });
});
