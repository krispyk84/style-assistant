// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, render } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// components/ui/sartorial-wit.tsx is presentational only — quotation +
// "Vesture — On style." sign-off, pinned height, aria-hidden — while
// hooks/use-sartorial-wit.ts owns the timer and the crossfade value. This
// pins the presentation contract: the quotation and sign-off render, the
// block is never announced or focusable, the height never shifts on a
// swap, the component itself never animates (Reduced Motion included),
// and the vermilion rule follows the active theme (light and dark).

const state = vi.hoisted(() => ({
  themeName: 'light' as 'light' | 'dark',
  views: [] as any[],
  animatedViews: [] as any[],
  appTexts: [] as any[],
  timingCalls: 0,
}));

vi.mock('react-native', () => ({
  Animated: {
    View: (props: { style?: unknown; children?: unknown }) => {
      state.animatedViews.push(props);
      return <div>{props.children as any}</div>;
    },
    timing: () => {
      state.timingCalls += 1;
      return { start: () => undefined, stop: () => undefined };
    },
  },
  StyleSheet: { create: (styles: unknown) => styles as any },
  View: (props: { children?: unknown; style?: unknown }) => {
    state.views.push(props);
    return <div>{props.children as any}</div>;
  },
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown; variant?: string; tone?: string; numberOfLines?: number }) => {
    state.appTexts.push(props);
    return (
      <span data-variant={props.variant ?? 'body'} data-tone={props.tone ?? 'default'}>
        {props.children as any}
      </span>
    );
  },
}));
vi.mock('@/contexts/theme-context', async () => {
  const { lightTheme, darkTheme } = await import('@/constants/themes');
  return { useTheme: () => ({ theme: state.themeName === 'dark' ? darkTheme : lightTheme }) };
});

const { SartorialWit } = await import('@/components/ui/sartorial-wit');
import { SARTORIAL_WIT } from '@/lib/sartorial-wit';

const firstEntry = SARTORIAL_WIT[0]!;
const secondEntry = SARTORIAL_WIT[1]!;
const fakeOpacity = { value: 1 } as any;

// RN style props arrive as an array ([styles.rule, { backgroundColor }]);
// flatten one level before asserting on a key.
function styleHas(view: any, key: string, value: unknown): boolean {
  const styles = Array.isArray(view?.style) ? view.style : [view?.style];
  return styles.some((style: any) => style?.[key] === value);
}

beforeEach(() => {
  state.themeName = 'light';
  state.views = [];
  state.animatedViews = [];
  state.appTexts = [];
  state.timingCalls = 0;
});

afterEach(() => {
  cleanup();
});

describe('SartorialWit — presentation', () => {
  it('renders the quotation in the quote role and the sign-off in metadata', () => {
    const { getByText } = render(<SartorialWit entry={firstEntry} opacity={fakeOpacity} />);
    expect(getByText(firstEntry.text)).toBeTruthy();
    expect(getByText('Vesture — On style.')).toBeTruthy();
    const [quotation, signOff] = state.appTexts;
    expect(quotation.variant).toBe('quote');
    expect(quotation.tone).toBe('muted');
    expect(quotation.numberOfLines).toBe(2);
    expect(signOff.variant).toBe('metadata');
    expect(signOff.tone).toBe('subtle');
  });

  it('is aria-hidden and never focusable', () => {
    render(<SartorialWit entry={firstEntry} opacity={fakeOpacity} />);
    const wrapper = state.views.find((view) => view.accessible === false);
    expect(wrapper).toBeTruthy();
    expect(wrapper.accessibilityElementsHidden).toBe(true);
    expect(wrapper.importantForAccessibility).toBe('no-hide-descendants');
  });

  it('has a pinned height sized for two quote lines plus the sign-off line', () => {
    render(<SartorialWit entry={firstEntry} opacity={fakeOpacity} />);
    const wrapper = state.views.find((view) => view.accessible === false);
    // 40 (two 20 pt quote lines) + 6 + 1 (vermilion rule) + 6 + 16
    // (one 16 pt metadata line) — nothing shifts when the quotation swaps.
    expect(wrapper.style.minHeight).toBe(69);
    const quoteWrap = state.animatedViews[0];
    expect(quoteWrap.style).toEqual(expect.arrayContaining([expect.objectContaining({ minHeight: 40 })]));
  });

  it('applies the hook-driven opacity and never animates itself', () => {
    const { rerender } = render(<SartorialWit entry={firstEntry} opacity={fakeOpacity} />);
    rerender(<SartorialWit entry={secondEntry} opacity={fakeOpacity} />);
    expect(state.timingCalls).toBe(0);
    const quoteWrap = state.animatedViews[state.animatedViews.length - 1];
    expect(quoteWrap.style).toEqual(expect.arrayContaining([expect.objectContaining({ opacity: fakeOpacity })]));
  });

  it('renders the swap with no animation under Reduced Motion', () => {
    // The component owns no animation at all: a swap under Reduced
    // Motion is the same render path — new text, opacity untouched.
    const { getByText, rerender } = render(<SartorialWit entry={firstEntry} opacity={fakeOpacity} />);
    expect(getByText(firstEntry.text)).toBeTruthy();
    rerender(<SartorialWit entry={secondEntry} opacity={fakeOpacity} />);
    expect(getByText(secondEntry.text)).toBeTruthy();
    expect(state.timingCalls).toBe(0);
    const quoteWrap = state.animatedViews[state.animatedViews.length - 1];
    expect(quoteWrap.style).toEqual(expect.arrayContaining([expect.objectContaining({ opacity: fakeOpacity })]));
  });

  it('uses the themed vermilion for the rule in light mode', () => {
    render(<SartorialWit entry={firstEntry} opacity={fakeOpacity} />);
    const rule = state.views.find((view) => styleHas(view, 'backgroundColor', '#C83B32'));
    expect(rule).toBeTruthy();
    expect(styleHas(rule, 'width', 24)).toBe(true);
    expect(styleHas(rule, 'height', 1)).toBe(true);
  });

  it('uses the themed vermilion for the rule in dark mode', async () => {
    state.themeName = 'dark';
    render(<SartorialWit entry={firstEntry} opacity={fakeOpacity} />);
    const rule = state.views.find((view) => styleHas(view, 'backgroundColor', '#D9534A'));
    expect(rule).toBeTruthy();
  });
});
