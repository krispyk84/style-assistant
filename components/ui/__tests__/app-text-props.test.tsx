// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
// The 02C refinement added accessibility passthrough props to AppText
// (accessibilityRole, maxFontSizeMultiplier, ellipsizeMode, accessible,
// testID) -- the 02B Closet gallery pilot had found AppText could only pass
// numberOfLines, so section headers needed a wrapping View for their role
// and tile captions could not cap Dynamic Type scaling. This pins that the
// props reach the underlying Text unchanged, and that the defaults are
// untouched (no role, no cap) when they aren't passed.

const captured = vi.hoisted(() => ({ props: null as any }));

vi.mock('react-native', () => ({
  Text: (props: { children?: unknown }) => {
    captured.props = props;
    return <span>{props.children as any}</span>;
  },
}));
vi.mock('@/contexts/theme-context', async () => {
  const { lightTheme } = await import('@/constants/themes');
  return { useTheme: () => ({ theme: lightTheme }) };
});

const { AppText } = await import('@/components/ui/app-text');

afterEach(() => {
  cleanup();
  captured.props = null;
});

describe('AppText accessibility passthrough (02C)', () => {
  it('forwards accessibilityRole, maxFontSizeMultiplier, ellipsizeMode and testID to Text', () => {
    render(
      <AppText
        variant="caption"
        accessibilityRole="header"
        maxFontSizeMultiplier={1.5}
        ellipsizeMode="tail"
        testID="tile-caption">
        A caption
      </AppText>,
    );
    expect(captured.props.accessibilityRole).toBe('header');
    expect(captured.props.maxFontSizeMultiplier).toBe(1.5);
    expect(captured.props.ellipsizeMode).toBe('tail');
    expect(captured.props.testID).toBe('tile-caption');
  });

  it('passes nothing extra when the props are omitted (no role, no cap)', () => {
    render(<AppText>Plain body</AppText>);
    expect(captured.props.accessibilityRole).toBeUndefined();
    expect(captured.props.maxFontSizeMultiplier).toBeUndefined();
    expect(captured.props.ellipsizeMode).toBeUndefined();
    expect(captured.props.testID).toBeUndefined();
  });
});
