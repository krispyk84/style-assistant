// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { ClosetItem } from '@/types/closet';

// ── Why this file exists ─────────────────────────────────────────────────────
//
/// CP04 (Phase 06): a closet tile's tap opens the item; its long-press
/// opens `ClosetItemActionsSheet` with the tile's contextual actions.
/// Project Swiss Package 05 (#43) set the reviewer's order — Build around
/// this / Wardrobes / Edit details / Pair with another item — and removed
/// "View details" (a plain tap already opens the item). Delete lives only in
/// the item detail sheet, so there is deliberately no destructive row. In pair-select mode the tile has no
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
  const onBuildAroundItem = vi.fn();
  const onItemWardrobes = vi.fn();
  render(
    <ClosetGridRow
      row={[item]}
      cellWidth={120}
      onPressItem={onPressItem}
      onEditItem={onEditItem}
      onPairItem={onPairItem}
      onBuildAroundItem={onBuildAroundItem}
      onItemWardrobes={onItemWardrobes}
      isSelectMode={props.isSelectMode}
      selectedItemIds={new Set()}
    />,
  );
  return { onPressItem, onEditItem, onPairItem, onBuildAroundItem, onItemWardrobes };
}

/** The sheet's action rows, in render order (each row is a role=button with its label). */
function menuLabels(): string[] {
  const sheet = screen.getByTestId('sheet');
  return Array.from(sheet.querySelectorAll('[role="button"]')).map((el) => el.getAttribute('aria-label') ?? '');
}

describe('Closet tile — long-press menu hierarchy (Package 05 — #43)', () => {
  it('lists Build around this / Wardrobes / Edit details / Pair with another item — in that order', () => {
    renderRow();

    fireEvent.contextMenu(screen.getByLabelText('Navy blazer, Spier & Mackay'));

    expect(sheetState.props?.visible).toBe(true);
    expect(menuLabels()).toEqual(['Build around this', 'Wardrobes', 'Edit details', 'Pair with another item']);
  });

  it('has no redundant View details row — a plain tap already opens the item', () => {
    const { onPressItem } = renderRow();

    fireEvent.contextMenu(screen.getByLabelText('Navy blazer, Spier & Mackay'));
    expect(screen.queryByText('View details')).toBeNull();

    cleanup();
    const second = renderRow();
    fireEvent.click(screen.getByLabelText('Navy blazer, Spier & Mackay'));
    expect(second.onPressItem).toHaveBeenCalledWith(item);
    expect(onPressItem).not.toHaveBeenCalled();
  });

  it('never contains a destructive action', () => {
    renderRow();

    fireEvent.contextMenu(screen.getByLabelText('Navy blazer, Spier & Mackay'));

    for (const label of menuLabels()) {
      expect(label).not.toMatch(/delete|remove/i);
    }
    expect(screen.queryByText('Remove from closet')).toBeNull();
  });

  it('Build around this runs only after the sheet dismisses — the configuration handler, with the item', () => {
    const { onBuildAroundItem } = renderRow();

    fireEvent.contextMenu(screen.getByLabelText('Navy blazer, Spier & Mackay'));
    fireEvent.click(screen.getByText('Build around this'));
    expect(onBuildAroundItem).not.toHaveBeenCalled();

    act(() => sheetState.props?.onDismissed?.());

    expect(onBuildAroundItem).toHaveBeenCalledTimes(1);
    expect(onBuildAroundItem).toHaveBeenCalledWith(item);
  });

  it('Wardrobes runs only after the sheet dismisses, with the item', () => {
    const { onItemWardrobes } = renderRow();

    fireEvent.contextMenu(screen.getByLabelText('Navy blazer, Spier & Mackay'));
    fireEvent.click(screen.getByText('Wardrobes'));
    expect(onItemWardrobes).not.toHaveBeenCalled();

    act(() => sheetState.props?.onDismissed?.());

    expect(onItemWardrobes).toHaveBeenCalledTimes(1);
    expect(onItemWardrobes).toHaveBeenCalledWith(item);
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

  it('Edit details runs only after the sheet dismisses, with the long-pressed item', () => {
    const { onEditItem } = renderRow();

    fireEvent.contextMenu(screen.getByLabelText('Navy blazer, Spier & Mackay'));
    fireEvent.click(screen.getByText('Edit details'));

    expect(onEditItem).not.toHaveBeenCalled();

    act(() => sheetState.props?.onDismissed?.());

    expect(onEditItem).toHaveBeenCalledTimes(1);
    expect(onEditItem).toHaveBeenCalledWith(item);
  });

  it('in pair-select mode the tile has no long-press menu — its job there is selection', () => {
    renderRow({ isSelectMode: true });

    fireEvent.contextMenu(screen.getByLabelText('Navy blazer, Spier & Mackay'));

    expect(sheetState.props).toBeNull();
    expect(screen.queryByText('Build around this')).toBeNull();
  });
});

describe('Closet tile — captions and gallery chrome (Package 05 — #26, #29, #36)', () => {
  const longItem = {
    ...item,
    id: 'item-2',
    title: 'Navy wool double-breasted peak lapel blazer with patch pockets',
    brand: 'Speir & Mackay',
  } as unknown as ClosetItem;

  function renderCaptionRow(compactCaptions: boolean) {
    return render(
      <ClosetGridRow
        row={[longItem]}
        cellWidth={80}
        columnCount={4}
        onPressItem={vi.fn()}
        compactCaptions={compactCaptions}
        selectedItemIds={new Set()}
      />,
    );
  }

  it('at 4 columns the visible caption is the deterministic short name; the full title stays in the accessibility label', () => {
    const { container } = renderCaptionRow(true);
    const tile = screen.getByLabelText(/^Navy wool double-breasted peak lapel blazer with patch pockets/);
    expect(tile).toBeTruthy();
    expect(container.textContent).not.toContain('with patch pockets');
  });

  it('below 4 columns the caption keeps the full title', () => {
    const { container } = renderCaptionRow(false);
    expect(container.textContent).toContain('Navy wool double-breasted peak lapel blazer with patch pockets');
  });

  it('displays the canonical brand spelling without changing the stored value (#36)', () => {
    const { container } = renderCaptionRow(false);
    expect(container.textContent).toContain('Spier & Mackay');
    expect(container.textContent).not.toContain('Speir');
    expect(longItem.brand).toBe('Speir & Mackay');
  });

  it('renders no per-row pagination dots (#29)', () => {
    const { container } = renderCaptionRow(false);
    expect(container.querySelector('[data-testid*="dot"]')).toBeNull();
    expect(screen.queryByLabelText(/page \d/i)).toBeNull();
  });
});
