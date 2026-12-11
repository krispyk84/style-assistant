import { describe, expect, it } from 'vitest';

import type { ClosetItem } from '@/types/closet';
import {
  buildCategories, cellWidthForDensity, chunkIntoRows, coerceClosetDensity, COLUMN_COUNT,
  DEFAULT_CLOSET_DENSITY, groupByCategory, isDensityAllowed, locateItemInRows, locateItemInSections,
  pageIndexForOffset, resolveEffectiveDensity, type ClosetDensity, type ClosetSection,
} from '@/app/(app)/closet-grid-utils';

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
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

// ── Why this file exists ─────────────────────────────────────────────────────
// The 02B Closet gallery pilot kept the grid's paired-rows construction
// (DESIGN.md → The Anatomy of a Look → Grid layout): `chunkIntoRows` is the
// function that turns the flat item list into the explicit rows
// `ClosetGridRow` renders, so a regression here is a grid regression. These
// tests pin the density-aware chunking (Craft Pass 08, WP3: 2 / 3 / 4
// columns, 3 the default), the cell-width math, the 4-column gating, and
// the scroll-preservation locators the view reads from.

describe('chunkIntoRows', () => {
  it('chunks into rows of COLUMN_COUNT (3) by default', () => {
    const rows = chunkIntoRows([1, 2, 3, 4, 5, 6, 7].map((n) => item(`i${n}`, 'Shirts')));
    expect(rows).toHaveLength(3);
    expect(rows[0]!.map((i) => i.id)).toEqual(['i1', 'i2', 'i3']);
    expect(rows[1]!.map((i) => i.id)).toEqual(['i4', 'i5', 'i6']);
    // A short final row is a short row, not padded here -- the invisible
    // `flex: 1` spacers are ClosetGridRow's job, not this function's.
    expect(rows[2]!.map((i) => i.id)).toEqual(['i7']);
  });

  it('chunks at 2 columns for the editorial density', () => {
    const rows = chunkIntoRows([1, 2, 3, 4, 5].map((n) => item(`i${n}`, 'Shirts')), 2);
    expect(rows).toHaveLength(3);
    expect(rows[0]!.map((i) => i.id)).toEqual(['i1', 'i2']);
    expect(rows[2]!.map((i) => i.id)).toEqual(['i5']);
  });

  it('chunks at 4 columns for the compact density', () => {
    const rows = chunkIntoRows([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => item(`i${n}`, 'Shirts')), 4);
    expect(rows).toHaveLength(3);
    expect(rows[0]!.map((i) => i.id)).toEqual(['i1', 'i2', 'i3', 'i4']);
    expect(rows[2]!.map((i) => i.id)).toEqual(['i9']);
  });

  it('returns no rows for an empty closet', () => {
    expect(chunkIntoRows([])).toEqual([]);
    expect(chunkIntoRows([], 4)).toEqual([]);
  });

  it('DEFAULT_CLOSET_DENSITY is 3 (COLUMN_COUNT is the default)', () => {
    expect(DEFAULT_CLOSET_DENSITY).toBe(3);
    expect(COLUMN_COUNT).toBe(DEFAULT_CLOSET_DENSITY);
  });
});

describe('coerceClosetDensity', () => {
  it('passes 2/3/4 through and coerces anything else to the default', () => {
    expect(coerceClosetDensity(2)).toBe(2);
    expect(coerceClosetDensity(3)).toBe(3);
    expect(coerceClosetDensity(4)).toBe(4);
    expect(coerceClosetDensity(5)).toBe(3);
    expect(coerceClosetDensity('3')).toBe(3);
    expect(coerceClosetDensity(undefined)).toBe(3);
    expect(coerceClosetDensity(null)).toBe(3);
  });
});

describe('cellWidthForDensity', () => {
  it('splits the width minus outer and inner gutters evenly (390pt phone)', () => {
    // (390 - 20*2 - 10*(n-1)) / n
    expect(cellWidthForDensity(390, 3)).toBeCloseTo((390 - 40 - 20) / 3, 5);
    expect(cellWidthForDensity(390, 2)).toBeCloseTo((390 - 40 - 10) / 2, 5);
    expect(cellWidthForDensity(390, 4)).toBeCloseTo((390 - 40 - 30) / 4, 5);
  });

  it('matches the old inline 3-column arithmetic exactly', () => {
    expect(cellWidthForDensity(390, 3)).toBe(110);
  });
});

describe('isDensityAllowed / resolveEffectiveDensity', () => {
  it('2 and 3 columns are always allowed', () => {
    expect(isDensityAllowed(2, { width: 320, fontScale: 2 })).toBe(true);
    expect(isDensityAllowed(3, { width: 320, fontScale: 2 })).toBe(true);
  });

  it('4 columns needs a wide-enough viewport and restrained text size', () => {
    expect(isDensityAllowed(4, { width: 390, fontScale: 1 })).toBe(true);
    expect(isDensityAllowed(4, { width: 375, fontScale: 1.3 })).toBe(true);
    expect(isDensityAllowed(4, { width: 360, fontScale: 1 })).toBe(false);
    expect(isDensityAllowed(4, { width: 390, fontScale: 1.31 })).toBe(false);
    expect(isDensityAllowed(4, { width: 430, fontScale: 2 })).toBe(false);
  });

  it('resolveEffectiveDensity clamps a disallowed 4 to the default, passes the rest through', () => {
    expect(resolveEffectiveDensity(4, { width: 360, fontScale: 1 })).toBe(3);
    expect(resolveEffectiveDensity(4, { width: 390, fontScale: 1 })).toBe(4);
    expect(resolveEffectiveDensity(2, { width: 320, fontScale: 2 })).toBe(2);
    const d: ClosetDensity = 3;
    expect(resolveEffectiveDensity(d, { width: 320, fontScale: 2 })).toBe(3);
  });
});

describe('locateItemInRows / locateItemInSections', () => {
  const rows = [
    [item('a', 'Shirts'), item('b', 'Shirts')],
    [item('c', 'Shirts'), item('d', 'Shirts')],
    [item('e', 'Shirts')],
  ];

  it('finds the row containing the item in flat rows', () => {
    expect(locateItemInRows('a', rows)).toEqual({ kind: 'flat', rowIndex: 0 });
    expect(locateItemInRows('d', rows)).toEqual({ kind: 'flat', rowIndex: 1 });
    expect(locateItemInRows('e', rows)).toEqual({ kind: 'flat', rowIndex: 2 });
    expect(locateItemInRows('zzz', rows)).toBeNull();
  });

  it('finds the section and row containing the item in grouped sections', () => {
    const sections: ClosetSection[] = [
      { title: 'Bottoms', data: [[item('t1', 'Bottoms'), item('t2', 'Bottoms')]] },
      { title: 'Shirts', data: [[item('s1', 'Shirts')], [item('s2', 'Shirts')]] },
    ];
    expect(locateItemInSections('t2', sections)).toEqual({ kind: 'section', sectionIndex: 0, rowIndex: 0 });
    expect(locateItemInSections('s2', sections)).toEqual({ kind: 'section', sectionIndex: 1, rowIndex: 1 });
    expect(locateItemInSections('zzz', sections)).toBeNull();
  });
});

describe('pageIndexForOffset', () => {
  it('rounds to the nearest page and guards a zero page width', () => {
    expect(pageIndexForOffset(0, 100)).toBe(0);
    expect(pageIndexForOffset(49, 100)).toBe(0);
    expect(pageIndexForOffset(51, 100)).toBe(1);
    expect(pageIndexForOffset(100, 100)).toBe(1);
    expect(pageIndexForOffset(100, 0)).toBe(0);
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
