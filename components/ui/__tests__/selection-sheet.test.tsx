// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
// The 02C refinement converted SelectionSheet from a hand-rolled
// Modal/Animated/PanResponder sheet (hardcoded durations, quad easing,
// bouncy snap-back, no Reduce Motion) onto the shared BottomSheetModal.
// This pins the conversion's contract: the public API is unchanged (the
// three call sites conditionally mount it and needed no changes), a tap
// selects and starts the exit, tapping the selected option clears it
// (toggle-off), and onClose is reported only from onDismissed -- after
// the exit animation -- so the sheet is never torn down mid-slide.

const captured = vi.hoisted(() => ({ sheetProps: null as any, presses: [] as any[] }));

vi.mock('react-native', () => ({
  View: (props: { children?: unknown; style?: unknown }) => <div>{props.children as any}</div>,
}));
vi.mock('@/contexts/theme-context', async () => {
  const { lightTheme } = await import('@/constants/themes');
  return { useTheme: () => ({ theme: lightTheme }) };
});
vi.mock('@/components/ui/bottom-sheet-modal', () => ({
  BottomSheetModal: (props: { children?: unknown; visible?: boolean; onClose?: () => void; onDismissed?: () => void }) => {
    captured.sheetProps = props;
    return <div>{props.children as any}</div>;
  },
}));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: () => void; accessibilityLabel?: string }) => {
    captured.presses.push(props);
    return (
      <button data-label={props.accessibilityLabel} onClick={() => props.onPress?.()}>
        {props.children as any}
      </button>
    );
  },
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown }) => <span>{props.children as any}</span>,
}));
vi.mock('@/components/ui/app-icon', () => ({
  AppIcon: () => null,
}));

const { SelectionSheet } = await import('@/components/ui/selection-sheet');

const OPTIONS = [
  { value: 'a', label: 'Option A' },
  { value: 'b', label: 'Option B' },
] as const;

beforeEach(() => {
  captured.sheetProps = null;
  captured.presses = [];
});

afterEach(() => {
  cleanup();
});

describe('SelectionSheet on BottomSheetModal (02C)', () => {
  it('opens visible and reports onClose only from onDismissed', () => {
    const onClose = vi.fn();
    render(<SelectionSheet title="Pick one" options={OPTIONS} value={undefined} onSelect={() => undefined} onClose={onClose} />);
    expect(captured.sheetProps.visible).toBe(true);
    expect(captured.sheetProps.accessibilityLabel).toBe('Pick one');
    expect(onClose).not.toHaveBeenCalled();
    captured.sheetProps.onDismissed();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('tapping an option selects it and starts the exit', () => {
    const onSelect = vi.fn();
    const { getByText } = render(
      <SelectionSheet title="Pick one" options={OPTIONS} value={undefined} onSelect={onSelect} onClose={() => undefined} />,
    );
    fireEvent.click(getByText('Option B'));
    expect(onSelect).toHaveBeenCalledWith('b');
    expect(captured.sheetProps.visible).toBe(false);
  });

  it('tapping the selected option clears it (toggle-off)', () => {
    const onSelect = vi.fn();
    const { getByText } = render(
      <SelectionSheet title="Pick one" options={OPTIONS} value="a" onSelect={onSelect} onClose={() => undefined} />,
    );
    fireEvent.click(getByText('Option A'));
    expect(onSelect).toHaveBeenCalledWith(undefined);
  });
});
