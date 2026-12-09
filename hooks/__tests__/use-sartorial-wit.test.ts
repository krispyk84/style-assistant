// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// hooks/use-sartorial-wit.ts is the ONLY timer owner for Sartorial Wit:
// one 7 s setInterval, cleared on unmount, driving a shuffled deck with
// cross-session exclusion via AsyncStorage. These tests pin the cadence,
// the no-repeat guarantee across many advances, the unmount cleanup, and
// that a storage failure degrades to in-memory rotation without throwing.

const state = vi.hoisted(() => ({
  reduceMotion: false,
  failStorage: false,
  timingCalls: [] as { toValue: number; duration: number }[],
  storage: new Map<string, string>(),
}));

vi.mock('react-native', () => {
  class Value {
    value: number;
    constructor(initial: number) {
      this.value = initial;
    }
    setValue(next: number) {
      this.value = next;
    }
  }
  return {
    Animated: {
      Value,
      timing: (_value: unknown, config: { toValue: number; duration: number }) => {
        state.timingCalls.push({ toValue: config.toValue, duration: config.duration });
        return { start: (callback?: () => void) => callback?.(), stop: () => undefined };
      },
    },
  };
});
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn((key: string) => {
      if (state.failStorage) return Promise.reject(new Error('storage down'));
      return Promise.resolve(state.storage.get(key) ?? null);
    }),
    setItem: vi.fn((key: string, value: string) => {
      if (state.failStorage) return Promise.reject(new Error('storage down'));
      state.storage.set(key, value);
      return Promise.resolve();
    }),
  },
}));
vi.mock('@/hooks/use-reduce-motion', () => ({
  useReduceMotionEnabled: () => state.reduceMotion,
}));

const { useSartorialWit } = await import('@/hooks/use-sartorial-wit');
import { SARTORIAL_WIT } from '@/lib/sartorial-wit';

// The mocked Animated.Value (see the vi.mock above) stores its current
// value on `.value`; the real RN type exposes no such property, so read
// it through this cast rather than reaching past the type.
function opacityValue(opacity: { setValue: (value: number) => void }): number {
  return (opacity as unknown as { value: number }).value;
}

async function flushStorageLoad() {
  // The lazy exclusion load is one getItem + one JSON parse.
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function advanceOnce(result: { current: ReturnType<typeof useSartorialWit> }) {
  act(() => {
    vi.advanceTimersByTime(7000);
  });
  return result.current.entry;
}

beforeEach(() => {
  vi.useFakeTimers();
  state.reduceMotion = false;
  state.failStorage = false;
  state.timingCalls = [];
  state.storage.clear();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useSartorialWit — rotation', () => {
  it('renders a first entry immediately, before the storage load resolves', () => {
    const { result } = renderHook(() => useSartorialWit());
    expect(result.current.entry).toBeTruthy();
    expect(SARTORIAL_WIT.map((entry) => entry.id)).toContain(result.current.entry.id);
    expect(opacityValue(result.current.opacity)).toBe(1);
  });

  it('advances every 7 s, and not before', async () => {
    const { result } = renderHook(() => useSartorialWit());
    await flushStorageLoad();
    const first = result.current.entry;
    act(() => {
      vi.advanceTimersByTime(6999);
    });
    expect(result.current.entry).toBe(first);
    const second = advanceOnce(result);
    expect(second.id).not.toBe(first.id);
    const third = advanceOnce(result);
    expect(third.id).not.toBe(second.id);
  });

  it('never shows the same entry twice in a row across many advances', async () => {
    const { result } = renderHook(() => useSartorialWit());
    await flushStorageLoad();
    let previous = result.current.entry.id;
    // Three full decks — every reshuffle boundary is exercised.
    for (let i = 0; i < SARTORIAL_WIT.length * 3; i += 1) {
      const next = advanceOnce(result);
      expect(next.id).not.toBe(previous);
      previous = next.id;
    }
  });

  it('crossfades over the 220 ms crossfade token on each advance', async () => {
    const { result } = renderHook(() => useSartorialWit());
    await flushStorageLoad();
    state.timingCalls = [];
    advanceOnce(result);
    // Fade out then fade in, both at motion.duration.crossfade.
    expect(state.timingCalls).toEqual([
      { toValue: 0, duration: 220 },
      { toValue: 1, duration: 220 },
    ]);
  });

  it('clears its timer on unmount — no further rotation after', async () => {
    const { result, unmount } = renderHook(() => useSartorialWit());
    await flushStorageLoad();
    const entry = result.current.entry;
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    act(() => {
      vi.advanceTimersByTime(70000);
    });
    expect(result.current.entry).toBe(entry);
  });
});

describe('useSartorialWit — Reduced Motion', () => {
  it('swaps instantly with no animation and opacity pinned at 1', async () => {
    state.reduceMotion = true;
    const { result } = renderHook(() => useSartorialWit());
    await flushStorageLoad();
    const first = result.current.entry;
    advanceOnce(result);
    expect(result.current.entry.id).not.toBe(first.id);
    expect(state.timingCalls).toHaveLength(0);
    expect(opacityValue(result.current.opacity)).toBe(1);
  });
});

describe('useSartorialWit — cross-session exclusion', () => {
  it('persists the last shown id and recent ids after each advance', async () => {
    const { result } = renderHook(() => useSartorialWit());
    await flushStorageLoad();
    advanceOnce(result);
    advanceOnce(result);
    const raw = state.storage.get('style-assistant/sartorial-wit');
    expect(raw).toBeTruthy();
    const stored = JSON.parse(raw!);
    expect(stored.lastShownId).toBe(result.current.entry.id);
    expect(stored.recentIds).toContain(result.current.entry.id);
    expect(stored.recentIds.length).toBeLessThanOrEqual(10);
  });

  it('seeds the next shuffle from the stored exclusion set — the next entry is not a recent one', async () => {
    const recentIds = SARTORIAL_WIT.slice(0, 10).map((entry) => entry.id);
    state.storage.set(
      'style-assistant/sartorial-wit',
      JSON.stringify({ lastShownId: recentIds[9], recentIds }),
    );
    const { result } = renderHook(() => useSartorialWit());
    await flushStorageLoad();
    const next = advanceOnce(result);
    expect(recentIds).not.toContain(next.id);
  });

  it('ignores a corrupt stored value instead of throwing', async () => {
    state.storage.set('style-assistant/sartorial-wit', '{not json');
    const { result } = renderHook(() => useSartorialWit());
    await flushStorageLoad();
    const first = result.current.entry;
    advanceOnce(result);
    expect(result.current.entry.id).not.toBe(first.id);
  });
});

describe('useSartorialWit — storage failure', () => {
  it('degrades to in-memory rotation without throwing', async () => {
    state.failStorage = true;
    const { result } = renderHook(() => useSartorialWit());
    await flushStorageLoad();
    const first = result.current.entry;
    const second = advanceOnce(result);
    expect(second.id).not.toBe(first.id);
    const third = advanceOnce(result);
    expect(third.id).not.toBe(second.id);
  });
});

describe('useSartorialWit — preferredTheme hint', () => {
  it('draws from the themed sub-deck first, then falls back to the full deck', async () => {
    const { result } = renderHook(() => useSartorialWit('tailoring'));
    await flushStorageLoad();
    expect(result.current.entry.theme).toBe('tailoring');
    const second = advanceOnce(result);
    expect(second.theme).toBe('tailoring');
    const third = advanceOnce(result);
    expect(third.theme).toBe('tailoring');
    // Sub-deck exhausted (three tailoring entries) — the fourth draw
    // falls back to the full deck instead of repeating the theme.
    const fourth = advanceOnce(result);
    expect(fourth).toBeTruthy();
    expect(fourth.id).not.toBe(third.id);
  });
});
