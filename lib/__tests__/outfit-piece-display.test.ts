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
