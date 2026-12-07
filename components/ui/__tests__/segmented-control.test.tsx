// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
// The 02C refinement resolved the SegmentedControl's three gaps from the
// 02B Closet pilot: the 42pt height sat below the 44pt touch-target
// floor, there was no icon slot (so segment icons were dropped), and the
// selected pill carried a decorative shadow. This pins the 44pt height,
// the icon slot, and that the pill has no elevation.

const state = vi.hoisted(() => ({
  outerProps: null as any,
  pillStyle: null as unknown,
  icons: [] as any[],
}));

vi.mock('react-native', () => {
  class Value {
    setValue(_v: number) {}
  }
  return {
    Animated: {
      Value,
      timing: () => ({ start: () => undefined }),
      View: (props: { style?: unknown; children?: unknown }) => {
        state.pillStyle = props.style;
        return <div>{props.children as any}</div>;
      },
    },
    Easing: { out: (fn: (t: number) => number) => fn, cubic: (t: number) => t },
    View: (props: { children?: unknown; onLayout?: unknown; style?: unknown }) => {
      state.outerProps = props;
      return <div>{props.children as any}</div>;
    },
  };
});
vi.mock('@/contexts/theme-context', async () => {
  const { lightTheme } = await import('@/constants/themes');
  return { useTheme: () => ({ theme: lightTheme }) };
});
vi.mock('@/hooks/use-reduce-motion', () => ({ useReduceMotionEnabled: () => false }));
vi.mock('@/components/ui/app-icon', () => ({
  AppIcon: (props: unknown) => {
    state.icons.push(props);
    return null;
  },
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown }) => <span>{props.children as any}</span>,
}));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown }) => <div>{props.children as any}</div>,
}));

const { SegmentedControl } = await import('@/components/ui/segmented-control');

beforeEach(() => {
  state.outerProps = null;
  state.pillStyle = null;
  state.icons = [];
});

afterEach(() => {
  cleanup();
});

async function layout(width: number) {
  await act(async () => {
    state.outerProps.onLayout({ nativeEvent: { layout: { width } } });
  });
}

describe('SegmentedControl (02C)', () => {
  it('sits at the 44pt touch-target floor', () => {
    render(<SegmentedControl options={['recent', 'category']} value="recent" onChange={() => undefined} />);
    expect((state.outerProps.style as { height: number }).height).toBe(44);
  });

  it('renders a leading icon per option when icons are given', () => {
    render(
      <SegmentedControl
        options={['recent', 'category']}
        value="recent"
        onChange={() => undefined}
        icons={{ recent: 'clock', category: 'grid' }}
      />,
    );
    expect(state.icons.map((i) => i.name)).toEqual(['clock', 'grid']);
    expect(state.icons[0].size).toBe(16);
  });

  it('renders no icon when icons are omitted', () => {
    render(<SegmentedControl options={['recent', 'category']} value="recent" onChange={() => undefined} />);
    expect(state.icons).toHaveLength(0);
  });

  it('the selected pill carries no decorative shadow', async () => {
    render(<SegmentedControl options={['recent', 'category']} value="recent" onChange={() => undefined} />);
    await layout(300);
    const style = state.pillStyle as Record<string, unknown>;
    expect(style.shadowColor).toBeUndefined();
    expect(style.shadowOpacity).toBeUndefined();
    expect(style.shadowRadius).toBeUndefined();
    expect(style.elevation).toBeUndefined();
  });
});
