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
});
