// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { chunkIntoRows } from '@/app/(app)/closet-grid-utils';
import type { ClosetItem } from '@/types/closet';

const { useClosetNavigation } = await import('@/app/(app)/useClosetNavigation');

function item(id: string, category = 'Shirts'): ClosetItem {
  return {
    id,
    title: `Item ${id}`,
    brand: 'Brand',
    size: '',
    category,
    uploadedImageUrl: `file:///images/${id}.jpg`,
    sketchStatus: 'ready',
    savedAt: '2026-12-01T00:00:00.000Z',
  } as ClosetItem;
}

const ITEMS = [item('a'), item('b'), item('c', 'Trousers'), item('d', 'Trousers')];
const SECTIONS = [
  { title: 'Shirts', data: chunkIntoRows([ITEMS[0]!, ITEMS[1]!], 3) },
  { title: 'Trousers', data: chunkIntoRows([ITEMS[2]!, ITEMS[3]!], 3) },
];

describe('useClosetNavigation bulk assignment (C02/C03)', () => {
  it('starts with bulk mode off and no bulk selection', () => {
    const { result } = renderHook(() => useClosetNavigation({ items: ITEMS, sections: SECTIONS }));
    expect(result.current.isBulkSelectMode).toBe(false);
    expect(result.current.bulkSelectedIds).toEqual([]);
    expect(result.current.bulkTargetWardrobeId).toBeNull();
  });

  it('startBulkSelectMode enters bulk mode with the target wardrobe and no selection', () => {
    const { result } = renderHook(() => useClosetNavigation({ items: ITEMS, sections: SECTIONS }));
    act(() => result.current.startBulkSelectMode(undefined, 'w-business'));
    expect(result.current.isBulkSelectMode).toBe(true);
    expect(result.current.bulkTargetWardrobeId).toBe('w-business');
    expect(result.current.bulkSelectedIds).toEqual([]);
  });

  it('startBulkSelectMode with an item pre-selects it', () => {
    const { result } = renderHook(() => useClosetNavigation({ items: ITEMS, sections: SECTIONS }));
    act(() => result.current.startBulkSelectMode(ITEMS[0]!, 'w-business'));
    expect(result.current.bulkSelectedIds).toEqual(['a']);
  });

  it('bulk selection has no cap — three items select, unlike pairing', () => {
    const { result } = renderHook(() => useClosetNavigation({ items: ITEMS, sections: SECTIONS }));
    act(() => result.current.startBulkSelectMode(undefined, 'w-business'));
    act(() => result.current.toggleBulkItemSelected(ITEMS[0]!));
    act(() => result.current.toggleBulkItemSelected(ITEMS[1]!));
    act(() => result.current.toggleBulkItemSelected(ITEMS[2]!));
    expect(result.current.bulkSelectedIds).toEqual(['a', 'b', 'c']);
  });

  it('toggling a selected bulk item removes it', () => {
    const { result } = renderHook(() => useClosetNavigation({ items: ITEMS, sections: SECTIONS }));
    act(() => result.current.startBulkSelectMode(ITEMS[0]!, 'w-business'));
    act(() => result.current.toggleBulkItemSelected(ITEMS[0]!));
    expect(result.current.bulkSelectedIds).toEqual([]);
    expect(result.current.isBulkSelectMode).toBe(true);
  });

  it('bulk selection survives category and sort changes', () => {
    const { result } = renderHook(() => useClosetNavigation({ items: ITEMS, sections: SECTIONS }));
    act(() => result.current.startBulkSelectMode(undefined, 'w-business'));
    act(() => result.current.toggleBulkItemSelected(ITEMS[0]!));
    act(() => result.current.toggleBulkItemSelected(ITEMS[2]!));
    act(() => result.current.setSelectedCategory('Trousers'));
    act(() => result.current.setSortMode('recent'));
    expect(result.current.bulkSelectedIds).toEqual(['a', 'c']);
    expect(result.current.isBulkSelectMode).toBe(true);
  });

  it('exitBulkSelectMode clears the mode, the selection and the target', () => {
    const { result } = renderHook(() => useClosetNavigation({ items: ITEMS, sections: SECTIONS }));
    act(() => result.current.startBulkSelectMode(ITEMS[0]!, 'w-business'));
    act(() => result.current.exitBulkSelectMode());
    expect(result.current.isBulkSelectMode).toBe(false);
    expect(result.current.bulkSelectedIds).toEqual([]);
    expect(result.current.bulkTargetWardrobeId).toBeNull();
  });

  it('entering bulk mode exits pair mode and clears the pair selection', () => {
    const { result } = renderHook(() => useClosetNavigation({ items: ITEMS, sections: SECTIONS }));
    act(() => result.current.startPairSelectMode(ITEMS[0]!));
    act(() => result.current.togglePairItemSelected(ITEMS[1]!));
    expect(result.current.pairSelectedIds).toEqual(['a', 'b']);
    act(() => result.current.startBulkSelectMode(undefined, 'w-business'));
    expect(result.current.isBulkSelectMode).toBe(true);
    expect(result.current.isPairSelectMode).toBe(false);
    expect(result.current.pairSelectedIds).toEqual([]);
  });

  it('entering pair mode exits bulk mode and clears the bulk selection', () => {
    const { result } = renderHook(() => useClosetNavigation({ items: ITEMS, sections: SECTIONS }));
    act(() => result.current.startBulkSelectMode(ITEMS[0]!, 'w-business'));
    act(() => result.current.toggleBulkItemSelected(ITEMS[1]!));
    act(() => result.current.startPairSelectMode(ITEMS[2]!));
    expect(result.current.isPairSelectMode).toBe(true);
    expect(result.current.pairSelectedIds).toEqual(['c']);
    expect(result.current.isBulkSelectMode).toBe(false);
    expect(result.current.bulkSelectedIds).toEqual([]);
    expect(result.current.bulkTargetWardrobeId).toBeNull();
  });

  it('pairing still caps at exactly 2 — the bulk mode must not raise it', () => {
    const { result } = renderHook(() => useClosetNavigation({ items: ITEMS, sections: SECTIONS }));
    act(() => result.current.togglePairSelectMode());
    act(() => result.current.togglePairItemSelected(ITEMS[0]!));
    act(() => result.current.togglePairItemSelected(ITEMS[1]!));
    act(() => result.current.togglePairItemSelected(ITEMS[2]!));
    expect(result.current.pairSelectedIds).toEqual(['a', 'b']);
  });

  it('F1: in bulk mode the gallery derives from bulkItems, not the browsing scope', () => {
    // The F1 defect in test form: bulk mode used to receive only the
    // scoped items (the destination wardrobe's members), so entering
    // bulk mode on an empty wardrobe showed an empty grid. The caller
    // now passes the full inventory as bulkItems; the hook switches to
    // it the moment bulk mode is on.
    const scoped = [ITEMS[0]!]; // a 1-member wardrobe
    const bulkSections = [
      { title: 'Shirts', data: chunkIntoRows([ITEMS[0]!, ITEMS[1]!], 3) },
      { title: 'Trousers', data: chunkIntoRows([ITEMS[2]!, ITEMS[3]!], 3) },
    ];
    const { result } = renderHook(() =>
      useClosetNavigation({ items: scoped, sections: SECTIONS, bulkItems: ITEMS, bulkSections }),
    );
    // Browsing: only the scoped member is visible.
    expect(result.current.displayItems).toEqual(scoped);
    act(() => result.current.startBulkSelectMode(undefined, 'w-business'));
    // Bulk mode: the full inventory is the source.
    expect(result.current.displayItems).toEqual(ITEMS);
    expect(result.current.filteredRows.flat()).toEqual(ITEMS);
  });

  it('F1: search in bulk mode searches the full inventory, not the scope', () => {
    const scoped = [ITEMS[0]!];
    const { result } = renderHook(() =>
      useClosetNavigation({ items: scoped, sections: SECTIONS, bulkItems: ITEMS, bulkSections: SECTIONS }),
    );
    act(() => result.current.setSearchQuery('Item c'));
    // Browsing: 'c' is outside the scope, so no match.
    expect(result.current.searchResults).toEqual([]);
    act(() => result.current.startBulkSelectMode(undefined, 'w-business'));
    // Bulk mode: the same query finds it in the full inventory.
    expect(result.current.searchResults.map((i) => i.id)).toEqual(['c']);
  });

  it('F1: exiting bulk mode restores the browsing scope', () => {
    const scoped = [ITEMS[0]!];
    const { result } = renderHook(() =>
      useClosetNavigation({ items: scoped, sections: SECTIONS, bulkItems: ITEMS, bulkSections: SECTIONS }),
    );
    act(() => result.current.startBulkSelectMode(undefined, 'w-business'));
    expect(result.current.displayItems).toEqual(ITEMS);
    act(() => result.current.exitBulkSelectMode());
    expect(result.current.displayItems).toEqual(scoped);
  });

  it('F6: bulk selection persists across category switches, sort changes, and search', () => {
    // Selection is id-based, not view-based: changing what the grid
    // shows must never drop a pending selection. (The wired-screen
    // level of this is covered by the closet-wardrobe-bulk suite.)
    const { result } = renderHook(() => useClosetNavigation({ items: ITEMS, sections: SECTIONS }));
    act(() => result.current.startBulkSelectMode(undefined, 'w-business'));
    act(() => result.current.toggleBulkItemSelected(ITEMS[0]!)); // 'a', Shirts
    act(() => result.current.toggleBulkItemSelected(ITEMS[2]!)); // 'c', Trousers
    expect(result.current.bulkSelectedIds).toEqual(['a', 'c']);

    // Switch to a category that hides both selected items.
    act(() => result.current.setSelectedCategory('Knitwear'));
    expect(result.current.displayItems).toEqual([]);
    expect(result.current.bulkSelectedIds).toEqual(['a', 'c']);

    // Change the sort — the selection is untouched.
    act(() => result.current.setSortMode('recent'));
    expect(result.current.bulkSelectedIds).toEqual(['a', 'c']);

    // Search for something else — still untouched, and still in bulk mode.
    act(() => result.current.setSearchQuery('Item d'));
    expect(result.current.bulkSelectedIds).toEqual(['a', 'c']);
    expect(result.current.isBulkSelectMode).toBe(true);
    expect(result.current.bulkTargetWardrobeId).toBe('w-business');

    // Back to the unfiltered view: the selection is still there.
    act(() => result.current.setSearchQuery(''));
    act(() => result.current.setSelectedCategory(null));
    expect(result.current.bulkSelectedIds).toEqual(['a', 'c']);
  });

  it('F6: the destination stays fixed while browsing/filtering/searching in bulk mode', () => {
    const { result } = renderHook(() => useClosetNavigation({ items: ITEMS, sections: SECTIONS }));
    act(() => result.current.startBulkSelectMode(undefined, 'w-business'));
    act(() => result.current.setSelectedCategory('Shirts'));
    act(() => result.current.setSortMode('recent'));
    act(() => result.current.setSearchQuery('Item a'));
    expect(result.current.bulkTargetWardrobeId).toBe('w-business');
    // Exiting (cancel) clears the selection but the target is gone too —
    // the next bulk session picks its destination fresh.
    act(() => result.current.exitBulkSelectMode());
    expect(result.current.bulkSelectedIds).toEqual([]);
    expect(result.current.bulkTargetWardrobeId).toBeNull();
    expect(result.current.isBulkSelectMode).toBe(false);
  });

  it('F3: removeBulkItems removes only the given ids, preserving the rest', () => {
    const { result } = renderHook(() => useClosetNavigation({ items: ITEMS, sections: SECTIONS }));
    act(() => result.current.startBulkSelectMode(undefined, 'w-business'));
    act(() => result.current.addBulkItems(['a', 'b', 'c']));
    act(() => result.current.removeBulkItems(['b']));
    expect(result.current.bulkSelectedIds).toEqual(['a', 'c']);
    // Still in bulk mode, destination intact.
    expect(result.current.isBulkSelectMode).toBe(true);
    expect(result.current.bulkTargetWardrobeId).toBe('w-business');
  });

  it('F3: removeBulkItems is a no-op for ids that were never selected', () => {
    const { result } = renderHook(() => useClosetNavigation({ items: ITEMS, sections: SECTIONS }));
    act(() => result.current.startBulkSelectMode(undefined, 'w-business'));
    act(() => result.current.addBulkItems(['a']));
    act(() => result.current.removeBulkItems(['b', 'c']));
    expect(result.current.bulkSelectedIds).toEqual(['a']);
  });

  it('F3: addBulkItems merges ids without disturbing the existing selection', () => {
    const { result } = renderHook(() => useClosetNavigation({ items: ITEMS, sections: SECTIONS }));
    act(() => result.current.startBulkSelectMode(undefined, 'w-business'));
    act(() => result.current.toggleBulkItemSelected(ITEMS[0]!));
    act(() => result.current.addBulkItems(['b', 'c']));
    expect(result.current.bulkSelectedIds).toEqual(['a', 'b', 'c']);
    // Re-adding an already-selected id is a no-op, not a duplicate.
    act(() => result.current.addBulkItems(['a', 'd']));
    expect(result.current.bulkSelectedIds).toEqual(['a', 'b', 'c', 'd']);
  });

  it('F3: clearBulkSelection empties the selection and stays in bulk mode', () => {
    const { result } = renderHook(() => useClosetNavigation({ items: ITEMS, sections: SECTIONS }));
    act(() => result.current.startBulkSelectMode(undefined, 'w-business'));
    act(() => result.current.toggleBulkItemSelected(ITEMS[0]!));
    act(() => result.current.toggleBulkItemSelected(ITEMS[1]!));
    act(() => result.current.clearBulkSelection());
    expect(result.current.bulkSelectedIds).toEqual([]);
    expect(result.current.isBulkSelectMode).toBe(true);
    expect(result.current.bulkTargetWardrobeId).toBe('w-business');
  });
});
