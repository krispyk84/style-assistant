// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { ClosetItem } from '@/types/closet';

// ── Why this file exists ─────────────────────────────────────────────────────
//
/// CP04 (Phase 06): a closet tile's tap opens the item; its long-press now
/// opens `ClosetItemActionsSheet` with the tile's contextual actions — View
/// details (the tap equivalent), Edit, Pair with another item. All three are
/// existing capabilities; Delete lives only in the item detail sheet, so
/// there is deliberately no Delete row. In pair-select mode the tile has no
/// long-press: its job there is selection. Actions run from the sheet's
/// `onDismissed`, after the exit animation (the WeekDayActionsSheet timing
/// contract), never on the tap itself. This file pins all of it, using the
/// same `BottomSheetModal` capture mock as
/// week-day-actions-sheet.test.tsx.

const sheetState = vi.hoisted(() => ({ props: null as { visible: boolean; onClose: () => void; onDismissed?: () => void } | null }));

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as never}</div>,
  ScrollView: (props: { children?: unknown }) => <div>{props.children as never}</div>,
}));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => <>{props.children}</> }));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  // A div, not a button: the tile nests the sheet's own PressableScale rows
  // once open, and a button-in-button warns on every render.
  PressableScale: (props: { children?: unknown; onPress?: (e: unknown) => void; onLongPress?: () => void; accessibilityLabel?: string }) => (
    <div
      role="button"
      aria-label={props.accessibilityLabel}
      onClick={(e) => props.onPress?.(e)}
      onContextMenu={(e) => {
        e.preventDefault();
        props.onLongPress?.();
      }}>
      {props.children as never}
    </div>
  ),
}));
vi.mock('@/components/ui/vesture-orbit', () => ({ VestureOrbit: () => null }));
vi.mock('@/components/ui/bottom-sheet-modal', () => ({
  BottomSheetModal: (props: { visible: boolean; onClose: () => void; onDismissed?: () => void; children?: unknown }) => {
    sheetState.props = props;
    return props.visible ? <div data-testid="sheet">{props.children as never}</div> : null;
  },
}));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#1C1C1E',
        border: '#E5E5EA',
        danger: '#FF3B30',
        inverseText: '#FFFFFF',
        mutedText: '#6E6E73',
        subtleText: '#8E8E93',
        surface: '#FFFFFF',
        text: '#1C1C1E',
        card: '#FFFFFF',
      },
    },
  }),
}));

const { ClosetGridRow } = await import('@/components/closet/ClosetGrid');

afterEach(() => {
  cleanup();
  sheetState.props = null;
});

const item = {
  id: 'item-1',
  title: 'Navy blazer',
  brand: 'Spier & Mackay',
  category: 'Blazer',
  sketchImageUrl: 'https://example.com/blazer.png',
  uploadedImageUrl: null,
  sketchStatus: 'ready',
  savedAt: '2026-12-01T00:00:00.000Z',
} as unknown as ClosetItem;

function renderRow(props: { isSelectMode?: boolean } = {}) {
  const onPressItem = vi.fn();
  const onEditItem = vi.fn();
  const onPairItem = vi.fn();
  render(
    <ClosetGridRow
      row={[item]}
      cellWidth={120}
      onPressItem={onPressItem}
      onEditItem={onEditItem}
      onPairItem={onPairItem}
      isSelectMode={props.isSelectMode}
      selectedItemIds={new Set()}
    />,
  );
  return { onPressItem, onEditItem, onPairItem };
}

describe('Closet tile — CP04 long-press', () => {
  it('long-press opens the item actions sheet with View, Edit, and Pair — and no Delete', () => {
    renderRow();

    fireEvent.contextMenu(screen.getByLabelText('Navy blazer, Spier & Mackay'));

    expect(sheetState.props?.visible).toBe(true);
    expect(screen.getByText('View details')).toBeTruthy();
    expect(screen.getByText('Edit')).toBeTruthy();
    expect(screen.getByText('Pair with another item')).toBeTruthy();
    expect(screen.queryByText('Delete')).toBeNull();
  });

  it('Pair with another item runs only after the sheet dismisses, with the long-pressed item', () => {
    const { onPairItem } = renderRow();

    fireEvent.contextMenu(screen.getByLabelText('Navy blazer, Spier & Mackay'));
    fireEvent.click(screen.getByText('Pair with another item'));

    expect(sheetState.props?.visible).toBe(false);
    expect(onPairItem).not.toHaveBeenCalled();

    act(() => sheetState.props?.onDismissed?.());

    expect(onPairItem).toHaveBeenCalledTimes(1);
    expect(onPairItem).toHaveBeenCalledWith(item);
  });

  it('Edit runs only after the sheet dismisses, with the long-pressed item', () => {
    const { onEditItem } = renderRow();

    fireEvent.contextMenu(screen.getByLabelText('Navy blazer, Spier & Mackay'));
    fireEvent.click(screen.getByText('Edit'));

    expect(onEditItem).not.toHaveBeenCalled();

    act(() => sheetState.props?.onDismissed?.());

    expect(onEditItem).toHaveBeenCalledTimes(1);
    expect(onEditItem).toHaveBeenCalledWith(item);
  });

  it('in pair-select mode the tile has no long-press menu — its job there is selection', () => {
    renderRow({ isSelectMode: true });

    fireEvent.contextMenu(screen.getByLabelText('Navy blazer, Spier & Mackay'));

    expect(sheetState.props).toBeNull();
    expect(screen.queryByText('View details')).toBeNull();
  });
});
