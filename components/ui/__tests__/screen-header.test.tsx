// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

import { darkTheme } from '@/constants/themes';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// Phase 02A audit D21: ScreenHeader imported the static light `theme`, so its
// back chevron rendered #1C1C1E on dark mode's #000000 background —
// effectively invisible. It also rendered the title as an uppercase eyebrow
// with `letterSpacing: 2`, overriding the role table (DESIGN.md → Uppercase
// discipline). This pins: theme-aware chevron, a sentence-case `itemTitle`
// with no tracking override, a labelled 44pt back target, and the new
// right-action slot. Rendered under the DARK theme on purpose.

const captured = vi.hoisted(() => ({ icons: [] as any[], texts: [] as any[], pressables: [] as any[], back: vi.fn() }));

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as any}</div>,
}));
vi.mock('expo-router', () => ({ router: { back: captured.back } }));
vi.mock('@/contexts/theme-context', async () => {
  const { darkTheme: t } = await import('@/constants/themes');
  return { useTheme: () => ({ theme: t }) };
});
vi.mock('@/components/ui/app-icon', () => ({
  AppIcon: (props: unknown) => {
    captured.icons.push(props);
    return null;
  },
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown }) => {
    captured.texts.push(props);
    return <span>{props.children as any}</span>;
  },
}));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: () => void; testID?: string }) => {
    captured.pressables.push(props);
    return (
      <button data-testid={props.testID} onClick={props.onPress}>
        {props.children as any}
      </button>
    );
  },
}));

const { ScreenHeader } = await import('@/components/ui/screen-header');

afterEach(() => {
  cleanup();
  captured.icons = [];
  captured.texts = [];
  captured.pressables = [];
  captured.back.mockReset();
});

describe('ScreenHeader', () => {
  it('draws the back chevron in the ACTIVE theme’s text colour (visible in dark mode)', () => {
    render(<ScreenHeader showBack />);
    const chevron = captured.icons.find((i) => i.name === 'chevron-left');
    expect(chevron.color).toBe(darkTheme.colors.text);
    expect(chevron.color).not.toBe(darkTheme.colors.background);
  });

  it('labels the back control and lifts it to the 44pt touch-target floor', () => {
    render(<ScreenHeader showBack />);
    const back = captured.pressables[0];
    expect(back.accessibilityRole).toBe('button');
    expect(back.accessibilityLabel).toBe('Back');
    expect(back.style.width + back.hitSlop * 2).toBeGreaterThanOrEqual(44);
    expect(back.style.height + back.hitSlop * 2).toBeGreaterThanOrEqual(44);
  });

  it('goes back via the router by default, or via onBack when given', () => {
    const { getByTestId, rerender } = render(<ScreenHeader showBack />);
    fireEvent.click(getByTestId('screen-header-back'));
    expect(captured.back).toHaveBeenCalledTimes(1);
    const onBack = vi.fn();
    rerender(<ScreenHeader showBack onBack={onBack} />);
    fireEvent.click(getByTestId('screen-header-back'));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(captured.back).toHaveBeenCalledTimes(1);
  });

  it('renders the title as a sentence-case itemTitle, never an eyebrow with a tracking override', () => {
    render(<ScreenHeader title="Ask a stylist" />);
    const title = captured.texts.find((t) => t.children === 'Ask a stylist');
    expect(title.variant).toBe('itemTitle');
    expect(title.style?.letterSpacing).toBeUndefined();
  });

  it('renders a right action in its own slot', () => {
    const { getByText } = render(<ScreenHeader title="Week" rightAction={<span>Edit</span>} />);
    expect(getByText('Edit')).toBeTruthy();
  });
});
