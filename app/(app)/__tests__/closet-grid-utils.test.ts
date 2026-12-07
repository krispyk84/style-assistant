import { describe, expect, it } from 'vitest';

import type { ClosetItem } from '@/types/closet';
import { buildCategories, chunkIntoRows, COLUMN_COUNT, groupByCategory } from '@/app/(app)/closet-grid-utils';

function item(id: string, category: string, title = id): ClosetItem {
  return {
    id,
    title,
    brand: '',
    size: '',
    category,
    uploadedImageUrl: null,
    sketchImageUrl: null,
    sketchStatus: 'ready',
    savedAt: '2026-12-01T00:00:00.000Z',
  };
}

// ── Why this file exists ─────────────────────────────────────────────────────
// The 02B Closet gallery pilot kept the grid's paired-rows construction
// (DESIGN.md → The Anatomy of a Look → Grid layout): `chunkIntoRows` is the
// function that turns the flat item list into the explicit rows
// `ClosetGridRow` renders, so a regression here is a grid regression. These
// tests pin the 3-column chunking (COLUMN_COUNT stays fixed -- Craft Pass 08
// adjustable density is not started) and the category grouping/sorting the
// SectionList and the category filter both read from.

describe('chunkIntoRows', () => {
  it('chunks into rows of COLUMN_COUNT (3)', () => {
    const rows = chunkIntoRows([1, 2, 3, 4, 5, 6, 7].map((n) => item(`i${n}`, 'Shirts')));
    expect(rows).toHaveLength(3);
    expect(rows[0]!.map((i) => i.id)).toEqual(['i1', 'i2', 'i3']);
    expect(rows[1]!.map((i) => i.id)).toEqual(['i4', 'i5', 'i6']);
    // A short final row is a short row, not padded here -- the invisible
    // `flex: 1` spacers are ClosetGridRow's job, not this function's.
    expect(rows[2]!.map((i) => i.id)).toEqual(['i7']);
  });

  it('returns no rows for an empty closet', () => {
    expect(chunkIntoRows([])).toEqual([]);
  });

  it('COLUMN_COUNT is fixed at 3 (no adjustable density yet)', () => {
    expect(COLUMN_COUNT).toBe(3);
  });
});

describe('groupByCategory', () => {
  it('groups by category, defaulting a missing category to Other', () => {
    const grouped = groupByCategory([
      item('a', 'Shirts'),
      item('b', 'Shoes'),
      item('c', 'Shirts'),
      item('d', ''),
    ]);
    expect(Object.keys(grouped).sort()).toEqual(['Other', 'Shirts', 'Shoes']);
    expect(grouped['Shirts']!.map((i) => i.id)).toEqual(['a', 'c']);
    expect(grouped['Other']!.map((i) => i.id)).toEqual(['d']);
  });
});

describe('buildCategories', () => {
  it('counts per category, sorted by label', () => {
    expect(
      buildCategories([item('a', 'Shoes'), item('b', 'Shirts'), item('c', 'Shirts')]),
    ).toEqual([
      { label: 'Shirts', count: 2 },
      { label: 'Shoes', count: 1 },
    ]);
  });
});
