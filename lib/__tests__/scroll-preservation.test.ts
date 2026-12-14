import { describe, expect, it } from 'vitest';

import {
  buildClosetViewKey,
  resolveScrollRestore,
  SCROLL_RESTORE_TOLERANCE,
} from '@/lib/scroll-preservation';

// Project Swiss Package 01 / finding #33 — dismissing a sheet without a
// change must not lose the browsing position; an applied change may move it.

const baseView = {
  density: 3,
  sortMode: 'category',
  selectedCategory: null,
  activeWardrobeId: null,
  isPairSelectMode: false,
  isBulkSelectMode: false,
};

describe('resolveScrollRestore', () => {
  const key = buildClosetViewKey(baseView);

  it('restores the snapshot offset when the view is unchanged but the list moved (the D16 reset)', () => {
    expect(resolveScrollRestore({ offsetY: 1840, viewKey: key }, { offsetY: 0, viewKey: key })).toBe(1840);
  });

  it('does nothing when the list is still where it was', () => {
    expect(resolveScrollRestore({ offsetY: 1840, viewKey: key }, { offsetY: 1840, viewKey: key })).toBeNull();
    expect(
      resolveScrollRestore({ offsetY: 1840, viewKey: key }, { offsetY: 1840 + SCROLL_RESTORE_TOLERANCE, viewKey: key }),
    ).toBeNull();
  });

  it('never overrides an applied change — repositioning is legitimate then', () => {
    const changed = buildClosetViewKey({ ...baseView, density: 2 });
    expect(resolveScrollRestore({ offsetY: 1840, viewKey: key }, { offsetY: 0, viewKey: changed })).toBeNull();
  });

  it('does nothing without a snapshot', () => {
    expect(resolveScrollRestore(null, { offsetY: 0, viewKey: key })).toBeNull();
  });
});

describe('buildClosetViewKey', () => {
  it('is stable for the same view', () => {
    expect(buildClosetViewKey(baseView)).toBe(buildClosetViewKey({ ...baseView }));
  });

  it('changes with everything that changes the rows on screen', () => {
    const key = buildClosetViewKey(baseView);
    const variants = [
      { density: 4 },
      { sortMode: 'recent' },
      { selectedCategory: 'Shirts' },
      { activeWardrobeId: 'w-1' },
      { isPairSelectMode: true },
      { isBulkSelectMode: true },
    ];
    const keys = variants.map((v) => buildClosetViewKey({ ...baseView, ...v }));
    for (const k of keys) expect(k).not.toBe(key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
