// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// Pins WeekDayActionsSheet's Phase 02B conversion to the shared
// BottomSheetModal (DESIGN.md → Presentation patterns): tapping an action
// row must NOT run the action immediately. The action is stored and runs
// from `onDismissed`, after the sheet has fully exited — because "Move to
// another day" opens WeekPickerModal (another native presentation), which
// must never be presented over a sheet that is still leaving. Dismissing
// with no action chosen runs nothing. The sheet keeps a local `visible`
// flag and reports `onClose` only from `onDismissed` (the
// SuggestedPieceSheet pattern), since the parent unmounts it in `onClose`.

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
    return props.visible ? <div data-testid="sheet">{props.children as never}</div> : null;
  },
}));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: { colors: { border: '#E5E5EA', danger: '#FF3B30', mutedText: '#6E6E73', text: '#1C1C1E' } },
  }),
}));

const { WeekDayActionsSheet } = await import('@/components/cards/week-day-actions-sheet');

afterEach(cleanup);

const actions = [
  { key: 'view', label: 'View outfit', icon: 'eye' as const, onPress: vi.fn() },
  { key: 'move', label: 'Move to another day', icon: 'calendar' as const, onPress: vi.fn() },
  { key: 'remove', label: 'Remove from week', icon: 'trash' as const, destructive: true, onPress: vi.fn() },
];

describe('WeekDayActionsSheet — deferred action after dismiss', () => {
  it('tapping an action dismisses the sheet but does not run the action until onDismissed', () => {
    const calls: string[] = [];
    const onClose = vi.fn(() => calls.push('close'));
    const moveAction = { ...actions[1]!, onPress: vi.fn(() => calls.push('move')) };
    render(<WeekDayActionsSheet title="Monday, December 7" actions={[actions[0]!, moveAction]} onClose={onClose} />);

    expect(screen.getByText('View outfit')).toBeTruthy();
    fireEvent.click(screen.getByText('Move to another day'));

    // Dismiss started (sheet hidden), but nothing has run yet.
    expect(sheetState.props?.visible).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
    expect(moveAction.onPress).not.toHaveBeenCalled();

    act(() => sheetState.props?.onDismissed?.());

    // Only once the exit finished: close first, then the action.
    expect(calls).toEqual(['close', 'move']);
  });

  it('dismissing with no action chosen only closes', () => {
    const onClose = vi.fn();
    const viewAction = { ...actions[0]!, onPress: vi.fn() };
    render(<WeekDayActionsSheet title="Monday, December 7" actions={[viewAction]} onClose={onClose} />);

    // Backdrop / drag / Android back: the sheet's own onClose.
    act(() => sheetState.props?.onClose());
    expect(sheetState.props?.visible).toBe(false);

    act(() => sheetState.props?.onDismissed?.());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(viewAction.onPress).not.toHaveBeenCalled();
  });
});
