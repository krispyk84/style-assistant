// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { ClosetItem } from '@/types/closet';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// F2 (Collections membership defect): in bulk-assignment mode a garment
// that is already a member of the destination wardrobe is marked and
// non-selectable — it renders an "Already in <wardrobe>" caption, shows
// no selection circle, and tapping it does nothing (it is not added to
// the selection or the commit count). A non-member tile in the same mode
// still toggles normally. This file pins that contract at the row level,
// using the same mocks as closet-grid-long-press.test.tsx.

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as never}</div>,
  ScrollView: (props: { children?: unknown }) => <div>{props.children as never}</div>,
}));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('@/components/ui/app-text', () => ({
  // A span (not a fragment) so each caption is its own element and
  // getByText can match one caption at a time.
  AppText: (props: { children?: unknown }) => <span>{props.children as never}</span>,
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: (e: unknown) => void; onLongPress?: () => void; accessibilityLabel?: string; accessibilityHint?: string }) => (
    <div
      role="button"
      aria-label={props.accessibilityLabel}
      aria-description={props.accessibilityHint}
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
  BottomSheetModal: (props: { visible: boolean; onClose: () => void; onDismissed?: () => void; children?: unknown }) => (
    props.visible ? <div data-testid="sheet">{props.children as never}</div> : null
  ),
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
});

const memberItem: ClosetItem = {
  id: 'item-member',
  title: 'Navy blazer',
  brand: 'Spier & Mackay',
  category: 'Blazers',
  savedAt: '2026-12-01T00:00:00.000Z',
  imageUrl: null,
  sketchStatus: 'ready',
  sketchImageUrl: null,
  uploadedImageUrl: null,
} as unknown as ClosetItem;

const nonMemberItem: ClosetItem = {
  ...memberItem,
  id: 'item-new',
  title: 'White Oxford shirt',
  brand: 'Spier & Mackay',
};

const MEMBER_LABEL = 'Already in Business wardrobe';

function renderRow(onToggleSelect: (item: ClosetItem) => void) {
  return render(
    <ClosetGridRow
      row={[memberItem, nonMemberItem]}
      cellWidth={100}
      columnCount={3}
      onPressItem={vi.fn()}
      isSelectMode
      selectedItemIds={new Set()}
      onToggleSelect={onToggleSelect}
      memberItemIds={new Set(['item-member'])}
      memberLabel={MEMBER_LABEL}
    />,
  );
}

describe('F2: bulk-mode member marking', () => {
  it('a member tile renders the "Already in <wardrobe>" caption', () => {
    renderRow(vi.fn());
    expect(screen.getByText(MEMBER_LABEL)).toBeTruthy();
    // Exactly one member caption — the non-member tile has none.
    expect(screen.getAllByText(MEMBER_LABEL)).toHaveLength(1);
  });

  it('a member tile is non-selectable: tapping it does not toggle', () => {
    const onToggleSelect = vi.fn();
    renderRow(onToggleSelect);
    const memberTile = screen.getByRole('button', { name: /Navy blazer/ });
    fireEvent.click(memberTile);
    expect(onToggleSelect).not.toHaveBeenCalled();
  });

  it('a non-member tile still toggles in the same mode', () => {
    const onToggleSelect = vi.fn();
    renderRow(onToggleSelect);
    const newTile = screen.getByRole('button', { name: /White Oxford shirt/ });
    fireEvent.click(newTile);
    expect(onToggleSelect).toHaveBeenCalledTimes(1);
    expect(onToggleSelect).toHaveBeenCalledWith(nonMemberItem);
  });

  it('a member tile advertises its status to assistive tech', () => {
    renderRow(vi.fn());
    const memberTile = screen.getByRole('button', { name: /Navy blazer/ });
    expect(memberTile.getAttribute('aria-label')).toContain(MEMBER_LABEL);
    expect(memberTile.getAttribute('aria-description')).toContain('Not selectable');
  });

  it('no member ids means no member captions and every tile toggles', () => {
    const onToggleSelect = vi.fn();
    render(
      <ClosetGridRow
        row={[memberItem, nonMemberItem]}
        cellWidth={100}
        columnCount={3}
        onPressItem={vi.fn()}
        isSelectMode
        selectedItemIds={new Set()}
        onToggleSelect={onToggleSelect}
      />,
    );
    expect(screen.queryByText(MEMBER_LABEL)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Navy blazer/ }));
    expect(onToggleSelect).toHaveBeenCalledTimes(1);
  });

  it('F3: in bulk mode the hint names the wardrobe, never "pairing"', () => {
    const onToggleSelect = vi.fn();
    render(
      <ClosetGridRow
        row={[nonMemberItem]}
        cellWidth={100}
        columnCount={3}
        onPressItem={vi.fn()}
        isSelectMode
        selectedItemIds={new Set()}
        onToggleSelect={onToggleSelect}
        isBulkSelectMode
        bulkTargetWardrobeName="Business"
      />,
    );
    const tile = screen.getByRole('button', { name: /White Oxford shirt/ });
    expect(tile.getAttribute('aria-description')).toBe('Activate to add to Business.');
  });

  it('F3: a selected tile in bulk mode says "Selected for <wardrobe>"', () => {
    const onToggleSelect = vi.fn();
    render(
      <ClosetGridRow
        row={[nonMemberItem]}
        cellWidth={100}
        columnCount={3}
        onPressItem={vi.fn()}
        isSelectMode
        selectedItemIds={new Set(['item-new'])}
        onToggleSelect={onToggleSelect}
        isBulkSelectMode
        bulkTargetWardrobeName="Business"
      />,
    );
    const tile = screen.getByRole('button', { name: /White Oxford shirt/ });
    expect(tile.getAttribute('aria-description')).toBe('Selected for Business. Activate to remove.');
  });

  it('F3: pair mode still says "pairing" (the bulk wording is mode-scoped)', () => {
    const onToggleSelect = vi.fn();
    render(
      <ClosetGridRow
        row={[nonMemberItem]}
        cellWidth={100}
        columnCount={3}
        onPressItem={vi.fn()}
        isSelectMode
        selectedItemIds={new Set()}
        onToggleSelect={onToggleSelect}
      />,
    );
    const tile = screen.getByRole('button', { name: /White Oxford shirt/ });
    expect(tile.getAttribute('aria-description')).toBe('Activate to select for pairing.');
  });
});
