import { describe, expect, it } from 'vitest';

import type { ClosetItem } from '@/types/closet';
import { scopeItemsToWardrobe } from '@/lib/wardrobes/closet-scope';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// F5 (Collections membership defect): while a wardrobe's member ids are
// loading or stale, the grid must not fall through to the full items
// array — that flash showed the whole closet under the new wardrobe's
// header. scopeItemsToWardrobe is the pure scoping rule: no scope → the
// full closet; a scope with matching ids → only its members; a scope
// with loading/stale ids → empty (the caller pairs it with the
// skeleton), never the full list. This file pins all three branches,
// plus the stale-ids case (ids for a DIFFERENT wardrobe).

function item(id: string): ClosetItem {
  return {
    id,
    title: `Item ${id}`,
    brand: 'Brand',
    size: '',
    category: 'Shirts',
    savedAt: '2026-12-01T00:00:00.000Z',
  } as unknown as ClosetItem;
}

const ITEMS = [item('a'), item('b'), item('c'), item('d')];

describe('F5: scopeItemsToWardrobe never falls through to the full list', () => {
  it('no active wardrobe → the full closet', () => {
    expect(scopeItemsToWardrobe(ITEMS, null, null)).toEqual(ITEMS);
  });

  it('active wardrobe with matching ids → only its members', () => {
    const ids = { wardrobeId: 'w-business', ids: new Set(['a', 'c']) };
    expect(scopeItemsToWardrobe(ITEMS, 'w-business', ids).map((i) => i.id)).toEqual(['a', 'c']);
  });

  it('active wardrobe with ids still loading (null) → empty, not the full list', () => {
    expect(scopeItemsToWardrobe(ITEMS, 'w-business', null)).toEqual([]);
  });

  it('active wardrobe with STALE ids (another wardrobe) → empty, not the previous scope', () => {
    // Switching Business → Weekend: the Business ids are still in state
    // while Weekend's load. The grid must not show Business members
    // under the Weekend header.
    const stale = { wardrobeId: 'w-business', ids: new Set(['a', 'b']) };
    expect(scopeItemsToWardrobe(ITEMS, 'w-weekend', stale)).toEqual([]);
  });

  it('an empty wardrobe with matching (empty) ids → empty', () => {
    const ids = { wardrobeId: 'w-business', ids: new Set<string>() };
    expect(scopeItemsToWardrobe(ITEMS, 'w-business', ids)).toEqual([]);
  });

  it('a member id that no longer exists in the closet is dropped', () => {
    const ids = { wardrobeId: 'w-business', ids: new Set(['a', 'gone']) };
    expect(scopeItemsToWardrobe(ITEMS, 'w-business', ids).map((i) => i.id)).toEqual(['a']);
  });
});
