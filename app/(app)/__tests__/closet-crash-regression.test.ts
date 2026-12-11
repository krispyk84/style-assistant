// @vitest-environment node
import { describe, expect, it } from 'vitest';

import type { ClosetItem } from '@/types/closet';
import {
  chunkIntoRows, groupByCategory, locateItemInRows, locateItemInSections, rowKeyForIndex,
} from '@/app/(app)/closet-grid-utils';

// ── Why this file exists ─────────────────────────────────────────────────────
// Corrective Pass Phase 2, P0: on Dec 8 the Closet crashed ~2.5s after
// launch with `TypeError: undefined is not a function` in the
// viewability/keyExtractor path. The unguarded `rowKeyExtractor` called
// `.map` on whatever VirtualizedList handed it; after a WP3 density
// re-chunk shrank the row count, viewability tokens measured under the old
// chunking reached indices that no longer existed, so `getItem` returned
// `undefined` and the keyExtractor threw — fatally, outside React render
// (no error boundary can catch it). These tests pin the guard, the density
// switch that triggers it, and the viewability-over-re-chunked-sections
// shape of the crash.

function item(id: string, category: string): ClosetItem {
  return {
    id,
    title: id,
    brand: '',
    size: '',
    category,
    uploadedImageUrl: null,
    sketchImageUrl: null,
    sketchStatus: 'ready',
    savedAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

function inventory(count: number): ClosetItem[] {
  const categories = ['Shirts', 'Trousers', 'Knitwear'];
  return Array.from({ length: count }, (_, i) => item(`i${i + 1}`, categories[i % categories.length]!));
}

describe('rowKeyForIndex (P0 crash guard)', () => {
  it('keeps the historical format for valid rows: joined item ids', () => {
    const rows = chunkIntoRows(inventory(3), 3);
    expect(rowKeyForIndex(rows[0], 0)).toBe('i1,i2,i3');
  });

  it('returns a stable fallback key — never throws — for undefined input', () => {
    expect(rowKeyForIndex(undefined, 7)).toBe('row-7');
  });

  it('returns a fallback key for null, non-array, and empty-array input', () => {
    expect(rowKeyForIndex(null, 0)).toBe('row-0');
    // A section-header token (the alternative crash hypothesis): an object, not a row.
    expect(rowKeyForIndex({ title: 'Shirts' }, 2)).toBe('row-2');
    expect(rowKeyForIndex('i1,i2', 3)).toBe('row-3');
    expect(rowKeyForIndex([], 4)).toBe('row-4');
  });

  it('skips undefined entries inside a row instead of throwing on `.id`', () => {
    const row = [item('i1', 'Shirts'), undefined, item('i3', 'Shirts')] as unknown as ClosetItem[];
    expect(rowKeyForIndex(row, 0)).toBe('i1,i3');
    expect(rowKeyForIndex([undefined, null] as unknown as ClosetItem[], 5)).toBe('row-5');
  });
});

describe('density switches with a full grid (the crash trigger)', () => {
  it('3→4 shrinks the row count: 30 items go from 10 rows to 8', () => {
    const items = inventory(30);
    expect(chunkIntoRows(items, 3)).toHaveLength(10);
    const rows4 = chunkIntoRows(items, 4);
    expect(rows4).toHaveLength(8);
  });

  it('4→3 grows the row count back: 30 items go from 8 rows to 10', () => {
    const items = inventory(30);
    expect(chunkIntoRows(items, 4)).toHaveLength(8);
    expect(chunkIntoRows(items, 3)).toHaveLength(10);
  });

  it('every anchor still locates in-range after the 3→4 re-chunk', () => {
    const items = inventory(30);
    const rows4 = chunkIntoRows(items, 4);
    for (const anchor of items) {
      const pos = locateItemInRows(anchor.id, rows4);
      expect(pos).not.toBeNull();
      expect(pos!.rowIndex).toBeGreaterThanOrEqual(0);
      expect(pos!.rowIndex).toBeLessThan(rows4.length);
    }
  });

  it('section anchors still locate in-range after the 3→4 re-chunk', () => {
    const items = inventory(30);
    const grouped = groupByCategory(items);
    const sections4 = Object.keys(grouped)
      .sort((a, b) => a.localeCompare(b))
      .map((cat) => ({ title: cat, data: chunkIntoRows(grouped[cat]!, 4) }));
    for (const anchor of items) {
      const pos = locateItemInSections(anchor.id, sections4);
      expect(pos?.kind).toBe('section');
      if (pos?.kind === 'section') {
        expect(pos.sectionIndex).toBeLessThan(sections4.length);
        expect(pos.rowIndex).toBeLessThan(sections4[pos.sectionIndex]!.data.length);
      }
    }
  });
});

describe('viewability update over re-chunked sections (the crash, replayed)', () => {
  it('keying every view token measured under the 3-col layout against the 4-col rows never throws', () => {
    const items = inventory(30);
    const rows3 = chunkIntoRows(items, 3);
    const rows4 = chunkIntoRows(items, 4);
    // The first viewability update after mount measures indices 0..9 under
    // the 3-col layout (10 rows). Under the 4-col layout there are only 8
    // rows — indices 8 and 9 are exactly the out-of-range tokens that
    // killed the app, because getItem returns undefined for them.
    for (let index = 0; index < rows3.length; index++) {
      const row = rows4[index];
      expect(() => rowKeyForIndex(row, index)).not.toThrow();
    }
    expect(rowKeyForIndex(rows4[8], 8)).toBe('row-8');
    expect(rowKeyForIndex(rows4[9], 9)).toBe('row-9');
    // The in-range tokens keep their historical keys.
    expect(rowKeyForIndex(rows4[0], 0)).toBe('i1,i2,i3,i4');
  });

  it('a stale view token for a deleted item resolves to a fallback key, not a throw', () => {
    const items = inventory(30);
    const rows4 = chunkIntoRows(items, 4);
    const stale = rows4.find((row) => row.some((i) => i.id === 'i31'));
    expect(rowKeyForIndex(stale, 3)).toBe('row-3');
  });
});
