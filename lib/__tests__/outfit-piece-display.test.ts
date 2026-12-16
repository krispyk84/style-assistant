import { describe, expect, it } from 'vitest';

import { resolveClosetConstrainedPieces } from '../outfit-piece-display';
import type { ClosetItem } from '@/types/closet';

function closetItem(overrides: Partial<ClosetItem>): ClosetItem {
  return {
    id: 'item-1',
    title: 'Item',
    brand: null,
    size: null,
    category: 'Blazer',
    uploadedImageUrl: null,
    sketchImageUrl: null,
    sketchStatus: 'ready',
    savedAt: new Date().toISOString(),
    ...overrides,
  } as ClosetItem;
}

describe('resolveClosetConstrainedPieces — pool pairing vs whole-closet fallback (Item 2 P0)', () => {
  it('pairs an exact-title slot to its pool item even though it scores 78, below the unified 85', () => {
    // Trip pieces are plain strings: inferred category 55 + colour 12 +
    // title 11 = 78. The pool is pre-validated (the generation already
    // chose these ids), so the category gate — not the unified threshold —
    // is the protection, and the pairing must still happen.
    const pool = [
      closetItem({ id: 'item-1', title: 'Navy blazer', category: 'Blazer' }),
      closetItem({ id: 'item-2', title: 'White sneakers', category: 'Sneakers' }),
    ];
    const resolved = resolveClosetConstrainedPieces(
      [
        { label: 'Outerwear', value: 'Navy blazer' },
        { label: 'Shoes', value: 'White sneakers' },
      ],
      ['item-1', 'item-2'],
      pool,
    );
    expect(resolved[0]!.matchedClosetItem?.id).toBe('item-1');
    expect(resolved[1]!.matchedClosetItem?.id).toBe('item-2');
  });

  it('does not pair a cross-category slot to a pool item (the category gate still applies)', () => {
    const pool = [closetItem({ id: 'item-1', title: 'Navy blazer', category: 'Blazer' })];
    const resolved = resolveClosetConstrainedPieces(
      [{ label: 'Top', value: 'White cotton t-shirt' }],
      ['item-1'],
      pool,
    );
    expect(resolved[0]!.matchedClosetItem).toBeNull();
  });

  it('the whole-closet fallback still respects the unified threshold (a 78-scoring item outside the pool does not match)', () => {
    // The slot names a piece with no id and no pool item; the only
    // candidate lives in the whole closet and scores 78 — below the
    // unified 85 — so the fallback must return null, not a weak match.
    const outside = closetItem({ id: 'item-9', title: 'Navy blazer', category: 'Blazer' });
    const resolved = resolveClosetConstrainedPieces(
      [{ label: 'Outerwear', value: 'Navy blazer' }],
      [],
      [outside],
    );
    expect(resolved[0]!.matchedClosetItem).toBeNull();
  });
});

describe('resolveClosetConstrainedPieces — whole-closet fallback tier cap (Item 2 P0)', () => {
  it('a pool match keeps its exact tier — only the whole-closet fallback is capped', () => {
    const pool = [
      closetItem({ id: 'item-1', title: 'Grey wool overcoat', category: 'Coat', colorFamily: 'grey', material: 'wool', formality: 'Formal', subcategory: 'wool overcoat' }),
    ];
    const resolved = resolveClosetConstrainedPieces(
      [{ label: 'Outerwear', value: 'Grey wool overcoat' }],
      ['item-1'],
      pool,
    );
    expect(resolved[0]!.matchedClosetItem?.id).toBe('item-1');
    expect(resolved[0]!.matchTier).toBe('exact');
  });

  it('a whole-closet fallback match is capped at Alternative, never Exact — even when the local score would tier it Exact', () => {
    // The slot names a piece the generation never gave a real id for, and
    // the pool is empty, so only the whole-closet fallback can match it.
    // The pair scores 129 and would tier Exact on its own merits — but a
    // best-effort whole-closet guess must not claim exactness.
    const outside = closetItem({
      id: 'item-9',
      title: 'Grey wool overcoat',
      category: 'Coat',
      colorFamily: 'grey',
      material: 'wool',
      formality: 'Formal',
      subcategory: 'wool overcoat',
    });
    const resolved = resolveClosetConstrainedPieces(
      [{ label: 'Outerwear', value: 'Grey wool overcoat' }],
      [],
      [outside],
    );
    expect(resolved[0]!.matchedClosetItem?.id).toBe('item-9');
    expect(resolved[0]!.matchTier).toBe('alternative');
  });
});

describe('resolveClosetConstrainedPieces — Project Rotation Package 6, enforcement point 2 (matched-item availability)', () => {
  it('carries the matched item\'s current availability state, never excluding it from matching', () => {
    const pool = [closetItem({ id: 'item-1', title: 'Navy blazer', category: 'Blazer', manualAvailabilityOverride: 'unavailable' } as Partial<ClosetItem>)];
    const resolved = resolveClosetConstrainedPieces([{ label: 'Outerwear', value: 'Navy blazer' }], ['item-1'], pool);
    expect(resolved[0]!.matchedClosetItem?.id).toBe('item-1');
    expect(resolved[0]!.matchedItemAvailabilityState).toBe('manually-unavailable');
  });

  it('a plainly available match carries no availability state', () => {
    const pool = [closetItem({ id: 'item-1', title: 'Navy blazer', category: 'Blazer' })];
    const resolved = resolveClosetConstrainedPieces([{ label: 'Outerwear', value: 'Navy blazer' }], ['item-1'], pool);
    expect(resolved[0]!.matchedItemAvailabilityState).toBeNull();
  });
});
