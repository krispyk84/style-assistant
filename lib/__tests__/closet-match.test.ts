import { describe, expect, it } from 'vitest';

import { findBestClosetMatch, scoreClosetMatch } from '../closet-match';
import type { ClosetItem } from '@/types/closet';
import type { OutfitPiece } from '@/types/look-request';

// The six bad matches from Karim's Dec 9, 2026 video (ChatGPT thread
// "Outfit Planner Issues"). Each fixture is a real on-device report: the
// matcher confidently labelled a functionally different garment as a
// closet match. These are regression fixtures — every one must return null
// at BOTH thresholds (raw 50 and sensitivity-50 ≈ 85), because the subtype
// guards hard-reject them before scoring ever runs.

function closetItem(overrides: Partial<ClosetItem>): ClosetItem {
  return {
    id: 'item-1',
    title: 'Item',
    brand: null,
    size: null,
    category: 'Coat',
    uploadedImageUrl: null,
    sketchImageUrl: null,
    sketchStatus: 'ready',
    savedAt: new Date().toISOString(),
    ...overrides,
  } as ClosetItem;
}

function piece(displayName: string, metadata: OutfitPiece['metadata'] = null): OutfitPiece {
  return { display_name: displayName, metadata };
}

const FIXTURES: Array<{
  name: string;
  piece: OutfitPiece;
  item: ClosetItem;
}> = [
  {
    name: '#1 grey wool overcoat → grey field-style jacket (wrong type and length)',
    piece: piece('Grey wool-blend overcoat', { category: 'Coat', color: 'Grey', formality: 'Formal' }),
    item: closetItem({
      title: 'Grey field-style jacket',
      category: 'Jacket',
      colorFamily: 'grey',
      material: 'wool',
      formality: 'Formal',
    }),
  },
  {
    name: '#2 charcoal slim-fit chinos → olive green cargo trousers (wrong colour and style)',
    piece: piece('Charcoal slim-fit chinos', { category: 'Trousers', color: 'Charcoal', formality: 'Smart Casual' }),
    item: closetItem({
      title: 'Olive green cargo trousers',
      category: 'Trousers',
      colorFamily: 'olive',
      material: 'cotton',
      formality: 'Smart Casual',
      subcategory: 'cargo trousers',
    }),
  },
  {
    name: '#3 tan wool overcoat → beige bomber jacket (wrong silhouette, length, construction)',
    piece: piece('Tan wool-blend overcoat', { category: 'Coat', color: 'Tan', formality: 'Formal' }),
    item: closetItem({
      title: 'Beige bomber-style jacket',
      category: 'Jacket',
      colorFamily: 'stone',
      material: 'wool',
      formality: 'Casual',
    }),
  },
  {
    name: '#4 charcoal wool overcoat → grey sport coat (wrong garment category)',
    piece: piece('Charcoal wool-blend overcoat', { category: 'Coat', color: 'Charcoal', formality: 'Formal' }),
    item: closetItem({
      title: 'Grey sport coat',
      category: 'Blazer',
      colorFamily: 'grey',
      material: 'wool',
      formality: 'Formal',
    }),
  },
  {
    name: '#5 brown suede chukka boots → brown suede Chelsea boots (wrong footwear type)',
    piece: piece('Brown suede chukka boots', { category: 'Boots', color: 'Brown', formality: 'Smart Casual' }),
    item: closetItem({
      title: 'Brown suede Chelsea boots',
      category: 'Boots',
      colorFamily: 'brown',
      material: 'suede',
      formality: 'Smart Casual',
    }),
  },
  {
    name: '#6 brown suede desert boots → brown suede Chelsea boots (wrong footwear type)',
    piece: piece('Brown suede desert boots', { category: 'Boots', color: 'Brown', formality: 'Smart Casual' }),
    item: closetItem({
      title: 'Brown suede Chelsea boots',
      category: 'Boots',
      colorFamily: 'brown',
      material: 'suede',
      formality: 'Smart Casual',
    }),
  },
];

describe('closet-match — the six Dec 9 fixtures must not match', () => {
  for (const fixture of FIXTURES) {
    it(`${fixture.name}: score is 0 (guard) and findBestClosetMatch returns null at both thresholds`, () => {
      expect(scoreClosetMatch(fixture.piece, fixture.item).total).toBe(0);
      // Raw threshold (no sensitivity passed) and sensitivity-50 (≈85).
      expect(findBestClosetMatch(fixture.piece, [fixture.item])).toBeNull();
      expect(findBestClosetMatch(fixture.piece, [fixture.item], undefined, 50)).toBeNull();
      // Even at the most lenient setting, a guard rejection is a rejection.
      expect(findBestClosetMatch(fixture.piece, [fixture.item], undefined, 0)).toBeNull();
    });
  }
});

describe('closet-match — positive controls must keep matching', () => {
  it('a genuine grey wool overcoat → grey wool overcoat still matches', () => {
    const p = piece('Grey wool overcoat', { category: 'Coat', color: 'Grey', formality: 'Formal' });
    const item = closetItem({
      title: 'Grey wool overcoat',
      category: 'Coat',
      colorFamily: 'grey',
      material: 'wool',
      formality: 'Formal',
      subcategory: 'wool overcoat',
    });
    expect(findBestClosetMatch(p, [item])).not.toBeNull();
    expect(findBestClosetMatch(p, [item], undefined, 50)).not.toBeNull();
    expect(scoreClosetMatch(p, item).total).toBeGreaterThanOrEqual(85);
  });

  it('a genuine brown suede chukka → brown suede chukka still matches', () => {
    const p = piece('Brown suede chukka boots', { category: 'Boots', color: 'Brown', formality: 'Smart Casual' });
    const item = closetItem({
      title: 'Brown suede chukka boots',
      category: 'Boots',
      colorFamily: 'brown',
      material: 'suede',
      formality: 'Smart Casual',
    });
    expect(findBestClosetMatch(p, [item])).not.toBeNull();
    expect(findBestClosetMatch(p, [item], undefined, 50)).not.toBeNull();
  });

  it('a genuine charcoal chinos → charcoal chinos (different brand) still matches', () => {
    const p = piece('Charcoal slim-fit chinos', { category: 'Trousers', color: 'Charcoal', formality: 'Smart Casual' });
    const item = closetItem({
      title: 'Charcoal slim chinos',
      category: 'Trousers',
      colorFamily: 'charcoal',
      material: 'cotton',
      formality: 'Smart Casual',
      subcategory: 'slim chinos',
    });
    expect(findBestClosetMatch(p, [item])).not.toBeNull();
    expect(findBestClosetMatch(p, [item], undefined, 50)).not.toBeNull();
  });

  it('the best candidate wins when the wardrobe holds both a right and a wrong item', () => {
    const p = piece('Brown suede chukka boots', { category: 'Boots', color: 'Brown', formality: 'Smart Casual' });
    const chelsea = closetItem({
      id: 'chelsea-1',
      title: 'Brown suede Chelsea boots',
      category: 'Boots',
      colorFamily: 'brown',
      material: 'suede',
      formality: 'Smart Casual',
    });
    const chukka = closetItem({
      id: 'chukka-1',
      title: 'Brown suede chukka boots',
      category: 'Boots',
      colorFamily: 'brown',
      material: 'suede',
      formality: 'Smart Casual',
    });
    // Order matters: the wrong item is listed first, so a naive argmax over
    // raw scores would have picked it before the guard existed.
    expect(findBestClosetMatch(p, [chelsea, chukka])?.id).toBe('chukka-1');
  });
});
