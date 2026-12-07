// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

import { motion } from '@/constants/theme';

// ── Why this file exists ─────────────────────────────────────────────────────
// The 02C refinement moved SkeletonBlock's timings onto the motion tokens
// (its 1000ms pulse legs and 0.6 breathe floor were local magic numbers)
// and onto the shared useReduceMotionEnabled hook. This pins that the
// pulse legs run at motion.duration.breathe / 2 and bottom out at
// motion.loading.minOpacity -- and that Reduce Motion stops the pulse at
// full opacity.

const state = vi.hoisted(() => ({
  reduceMotion: false,
  timingConfigs: [] as { toValue: number; duration: number }[],
  setValueCalls: [] as number[],
}));

vi.mock('react-native', () => {
  class Value {
    setValue(v: number) {
      state.setValueCalls.push(v);
    }
  }
  return {
    Animated: {
      Value,
      timing: (_value: unknown, config: { toValue: number; duration: number }) => {
        state.timingConfigs.push(config);
        return { start: () => undefined, stop: () => undefined };
      },
      sequence: (anims: unknown[]) => ({ start: () => undefined, stop: () => undefined }),
      loop: (anim: { start: () => void; stop: () => void }) => anim,
      View: (props: { children?: unknown }) => <div>{props.children as any}</div>,
    },
    Easing: { inOut: (fn: (t: number) => number) => fn, ease: (t: number) => t },
    View: (props: { children?: unknown }) => <div>{props.children as any}</div>,
  };
});
vi.mock('@/contexts/theme-context', async () => {
  const { lightTheme } = await import('@/constants/themes');
  return { useTheme: () => ({ theme: lightTheme }) };
});
vi.mock('@/hooks/use-reduce-motion', () => ({
  useReduceMotionEnabled: () => state.reduceMotion,
}));

const { SkeletonBlock } = await import('@/components/ui/skeleton');

beforeEach(() => {
  state.reduceMotion = false;
  state.timingConfigs = [];
  state.setValueCalls = [];
});

afterEach(() => {
  cleanup();
});

describe('SkeletonBlock motion tokens (02C)', () => {
  it('breathes over motion.duration.breathe, bottoming out at motion.loading.minOpacity', async () => {
    render(<SkeletonBlock width={100} height={100} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(state.timingConfigs).toHaveLength(2);
    expect(state.timingConfigs[0]).toMatchObject({
      toValue: motion.loading.minOpacity,
      duration: motion.duration.breathe / 2,
    });
    expect(state.timingConfigs[1]).toMatchObject({
      toValue: 1,
      duration: motion.duration.breathe / 2,
    });
  });

  it('holds still at full opacity under Reduce Motion', async () => {
    state.reduceMotion = true;
    render(<SkeletonBlock width={100} height={100} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(state.timingConfigs).toHaveLength(0);
    expect(state.setValueCalls).toContain(1);
  });
});
