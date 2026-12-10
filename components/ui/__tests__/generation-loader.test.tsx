// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// 2.4 integration (Corrective Pass Phase 2): GenerationLoader is the ONE
// shared full-screen generation loader composition —
// GenerateOutfitsScreen's loading branch + MultiLookResults' initial
// gate — so exactly one Sartorial Wit rotator exists in the app. These
// tests pin the composition (Orbit + ONE operational status line +
// rotating quotation closed by a short vermilion rule — no second
// heading, no divider, no sign-off), the 7 s rotation, and the
// guardrail: the timer is owned by the loader's lifetime, cleared
// mid-quotation on unmount, with no minimum display duration — and a
// pending illustration panel mounted next to the loader contributes no
// second timer.
//
// The real hook + real SartorialWit presenter render here (mocked RN
// primitives only); the panel test in
// components/generated/__tests__/GeneratedSketchPanel.test.tsx pins the
// panel's own static quotation.

const state = vi.hoisted(() => ({
  reduceMotion: false,
  storage: new Map<string, string>(),
  timingCalls: 0,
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
      View: (props: { style?: unknown; children?: unknown }) => <div>{props.children as any}</div>,
      timing: () => {
        state.timingCalls += 1;
        return { start: (callback?: () => void) => callback?.(), stop: () => undefined };
      },
    },
    StyleSheet: { create: (styles: unknown) => styles as any },
    View: (props: { children?: unknown; style?: unknown }) => <div>{props.children as any}</div>,
  };
});
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn((key: string) => Promise.resolve(state.storage.get(key) ?? null)),
    setItem: vi.fn((key: string, value: string) => {
      state.storage.set(key, value);
      return Promise.resolve();
    }),
  },
}));
vi.mock('@/hooks/use-reduce-motion', () => ({
  useReduceMotionEnabled: () => state.reduceMotion,
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown; variant?: string; tone?: string }) => (
    <span data-variant={props.variant ?? 'body'} data-tone={props.tone ?? 'default'}>
      {props.children as any}
    </span>
  ),
}));
vi.mock('@/components/ui/vesture-orbit', () => ({ VestureOrbit: () => null }));
vi.mock('@/contexts/theme-context', async () => {
  const { lightTheme } = await import('@/constants/themes');
  return { useTheme: () => ({ theme: lightTheme }) };
});
// Only needed for the one-rotator test, where a real pending panel
// mounts next to the loader — the panel's image path is never rendered
// there, but the module still has to resolve.
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('@/components/ui/remote-image-panel', () => ({
  RemoteImagePanel: () => null,
  SKETCH_ASPECT_RATIO: 1,
}));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown }) => props.children ?? null,
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/lib/api/authenticated-image-source', () => ({
  buildAuthenticatedImageSource: (url: string) => ({ uri: url }),
}));

const { GenerationLoader } = await import('@/components/ui/generation-loader');
const { GeneratedSketchPanel } = await import('@/components/generated/GeneratedSketchPanel');
import { SARTORIAL_WIT } from '@/lib/sartorial-wit';

function bodyText() {
  return document.body.textContent ?? '';
}

/** Which library entry (if any) is currently on screen. */
function visibleWitEntry(): string | null {
  const text = bodyText();
  const found = SARTORIAL_WIT.find((entry) => text.includes(entry.text));
  return found ? found.id : null;
}

beforeEach(() => {
  vi.useFakeTimers();
  state.reduceMotion = false;
  state.storage.clear();
  state.timingCalls = 0;
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('GenerationLoader — the one shared full-screen generation loader', () => {
  it('renders ONE operational status line above the rotating quotation — no second heading, no sign-off', () => {
    render(<GenerationLoader status="Curating look 1 of 3." />);
    expect(document.querySelector('[data-variant="itemTitle"]')?.textContent).toBe(
      'Curating look 1 of 3.',
    );
    expect(visibleWitEntry()).not.toBeNull();
    expect(bodyText()).not.toContain('Vesture — On style.');
    expect(bodyText()).not.toContain('Curating your looks.');
  });

  it('a single look reads "Curating your look." — never a count, never "1 of 1"', () => {
    render(<GenerationLoader status="Curating your look." />);
    expect(document.querySelector('[data-variant="itemTitle"]')?.textContent).toBe(
      'Curating your look.',
    );
    expect(bodyText()).not.toContain('1 of 1');
    expect(visibleWitEntry()).not.toBeNull();
  });

  it('variations generation reads its own line with no count', () => {
    render(<GenerationLoader status="Swapping in a few pieces." />);
    expect(bodyText()).toContain('Swapping in a few pieces.');
    expect(bodyText()).not.toContain('Creating look');
    expect(visibleWitEntry()).not.toBeNull();
  });

  it('rotates the quotation every 7 s to a different entry — never an immediate repeat', () => {
    render(<GenerationLoader status="Curating look 1 of 3." />);
    const first = visibleWitEntry();
    expect(first).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(7000);
    });
    const second = visibleWitEntry();
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    act(() => {
      vi.advanceTimersByTime(7000);
    });
    expect(visibleWitEntry()).not.toBe(second);
  });

  it('under Reduced Motion the quotation swaps instantly — no animation runs', () => {
    state.reduceMotion = true;
    render(<GenerationLoader status="Curating look 1 of 3." />);
    const first = visibleWitEntry();
    expect(first).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(7000);
    });
    const second = visibleWitEntry();
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    // No Animated.timing call: the hook swaps the text and pins opacity
    // at 1 instead of crossfading.
    expect(state.timingCalls).toBe(0);
  });

  it('unmounts mid-quotation with the interval cleared — no minimum display duration', () => {
    const clearSpy = vi.spyOn(globalThis, 'clearInterval');
    const { unmount } = render(<GenerationLoader status="Curating look 1 of 3." />);
    // 3 s in: the first quotation is still on screen, mid-cadence —
    // this is the moment the P1 stage flips to first-recommendation-ready.
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(visibleWitEntry()).not.toBeNull();
    unmount();
    expect(clearSpy).toHaveBeenCalled();
    // Advancing far past the cadence afterwards fires nothing — the
    // loader never holds a result hostage for the wit.
    expect(() =>
      act(() => {
        vi.advanceTimersByTime(30000);
      }),
    ).not.toThrow();
    clearSpy.mockRestore();
  });

  it('renders a muted wardrobe-name caption beneath the status line when one is given', () => {
    render(<GenerationLoader status="Curating your look." wardrobeName="Business" />);
    expect(document.querySelector('[data-variant="metadata"][data-tone="muted"]')?.textContent).toBe('Business');
  });

  it('renders no wardrobe caption for "All my closet" (null/undefined) — no change from before this feature', () => {
    const nullRender = render(<GenerationLoader status="Curating your look." wardrobeName={null} />);
    expect(document.querySelector('[data-variant="metadata"][data-tone="muted"]')).toBeNull();
    nullRender.unmount();
    render(<GenerationLoader status="Curating your look." />);
    expect(document.querySelector('[data-variant="metadata"][data-tone="muted"]')).toBeNull();
  });

  it('exactly one rotating instance: a pending illustration panel next to the loader adds no second timer', () => {
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    render(
      <>
        <GenerationLoader status="Curating look 1 of 3." />
        <GeneratedSketchPanel status="pending" />
      </>,
    );
    // The loader's hook owns the single 7 s interval; the panel's static
    // quotation is drawn once per mount (useMemo, no timer).
    expect(setIntervalSpy).toHaveBeenCalledTimes(1);
    expect(setIntervalSpy.mock.calls[0]![1]).toBe(7000);
    setIntervalSpy.mockRestore();
  });
});
