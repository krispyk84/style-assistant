// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// Pins LooksGalleryItemMenu's deferred-action contract (DESIGN.md → Looks):
// tapping an action row must NOT run the action immediately. The action is
// stored and runs from `onDismissed`, after the sheet has fully exited —
// because "Add to week" opens WeekPickerModal (another native
// presentation), which must never be presented over a sheet that is still
// leaving. Dismissing with no action chosen runs nothing. Mirrors the
// WeekDayActionsSheet test's structure and mocks.

const sheetState = vi.hoisted(() => ({ props: null as { visible: boolean; onClose: () => void; onDismissed?: () => void } | null }));

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as never}</div>,
}));
vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => <>{props.children}</> }));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: () => void }) => (
    <button onClick={props.onPress}>{props.children as never}</button>
  ),
}));
vi.mock('@/components/ui/bottom-sheet-modal', () => ({
  BottomSheetModal: (props: { visible: boolean; onClose: () => void; onDismissed?: () => void; children?: unknown }) => {
    sheetState.props = props;
    // The real BottomSheetModal keeps its children mounted through the
    // exit animation (visible=false, still mounted) — render them always
    // so a mid-exit second tap can be simulated.
    return <div data-testid="sheet">{props.children as never}</div>;
  },
}));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: { colors: { border: '#E5E5EA', danger: '#FF3B30', mutedText: '#6E6E73', text: '#1C1C1E' } },
  }),
}));

const { LooksGalleryItemMenu } = await import('@/components/cards/looks-gallery-item-menu');

afterEach(cleanup);

const actions = [
  { key: 'add-to-week', label: 'Add to week', icon: 'calendar' as const, onPress: vi.fn() },
  { key: 'remove', label: 'Remove from favourites', icon: 'trash' as const, destructive: true, onPress: vi.fn() },
];

describe('LooksGalleryItemMenu — deferred action after dismiss', () => {
  it('tapping an action dismisses the sheet but does not run the action until onDismissed', () => {
    const calls: string[] = [];
    const onClose = vi.fn(() => calls.push('close'));
    const addAction = { ...actions[0]!, onPress: vi.fn(() => calls.push('add-to-week')) };
    render(<LooksGalleryItemMenu title="Stone bomber, styled." actions={[addAction, actions[1]!]} onClose={onClose} />);

    expect(screen.getByText('Add to week')).toBeTruthy();
    fireEvent.click(screen.getByText('Add to week'));

    // The sheet asked to close (visible false) but the action has not run yet.
    expect(calls).toEqual([]);
    expect(sheetState.props?.visible).toBe(false);

    act(() => {
      sheetState.props?.onDismissed?.();
    });

    // onClose fires first, then the deferred action — in that order.
    expect(calls).toEqual(['close', 'add-to-week']);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('dismissing with no action chosen runs nothing', () => {
    const onClose = vi.fn();
    const removeAction = { ...actions[1]!, onPress: vi.fn() };
    render(<LooksGalleryItemMenu title="Stone bomber, styled." actions={[removeAction]} onClose={onClose} />);

    act(() => {
      sheetState.props?.onDismissed?.();
    });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(removeAction.onPress).not.toHaveBeenCalled();
  });

  it('a second tap while dismissing is ignored', () => {
    const onClose = vi.fn();
    const addAction = { ...actions[0]!, onPress: vi.fn() };
    render(<LooksGalleryItemMenu title="Stone bomber, styled." actions={[addAction]} onClose={onClose} />);

    fireEvent.click(screen.getByText('Add to week'));
    fireEvent.click(screen.getByText('Add to week'));

    act(() => {
      sheetState.props?.onDismissed?.();
    });

    expect(addAction.onPress).toHaveBeenCalledTimes(1);
  });
});
