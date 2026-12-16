import { describe, expect, it } from 'vitest';

import { findBestClosetMatch, findBestClosetMatchWithTier, scoreClosetMatch, thresholdForSensitivity, tierForMatch } from '../closet-match';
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

describe('closet-match — threshold unification (Item 2 P0)', () => {
  it('thresholdForSensitivity maps the documented scale', () => {
    // sensitivity 0 → 50% of max (65); 50 → 65% (85); 100 → 80% (104).
    expect(thresholdForSensitivity(0)).toBe(65);
    expect(thresholdForSensitivity(50)).toBe(85);
    expect(thresholdForSensitivity(100)).toBe(104);
    // The default (no sensitivity given) is the sensitivity-50 value.
    expect(thresholdForSensitivity()).toBe(85);
  });

  it('a pair scoring 66 — between the old raw floor (50) and the unified default (85) — does NOT match by default', () => {
    // Navy blazer → navy wool jacket: related category 30 + navy 22 +
    // formality exact 14 = 66. It cleared the old raw-50 threshold on
    // Compare/MultiLookResults while the sensitivity-aware screens (85)
    // rejected it — the same pair was a match on one screen and a
    // non-match on another. One sensitivity setting now governs all screens.
    const p = piece('Navy blazer', { category: 'Blazer', color: 'Navy', formality: 'Formal' });
    const item = closetItem({
      title: 'Navy wool jacket',
      category: 'Jacket',
      colorFamily: 'navy',
      material: 'wool',
      formality: 'Formal',
    });
    expect(scoreClosetMatch(p, item).total).toBe(66);
    expect(scoreClosetMatch(p, item).passesThreshold).toBe(false);
    expect(findBestClosetMatch(p, [item])).toBeNull();
    expect(findBestClosetMatch(p, [item], undefined, 50)).toBeNull();
    // At the most lenient setting (sensitivity 0 → threshold 65) it still matches.
    expect(findBestClosetMatch(p, [item], undefined, 0)).not.toBeNull();
  });

  it('a pair scoring at/above 85 matches at the default and at sensitivity 50', () => {
    const p = piece('Grey wool overcoat', { category: 'Coat', color: 'Grey', formality: 'Formal' });
    const item = closetItem({
      title: 'Grey wool overcoat',
      category: 'Coat',
      colorFamily: 'grey',
      material: 'wool',
      formality: 'Formal',
      subcategory: 'wool overcoat',
    });
    expect(scoreClosetMatch(p, item).total).toBeGreaterThanOrEqual(85);
    expect(findBestClosetMatch(p, [item])).not.toBeNull();
    expect(findBestClosetMatch(p, [item], undefined, 50)).not.toBeNull();
  });
});

describe('closet-match — gate-based tiers (Item 2 P0)', () => {
  it('tierForMatch is gate-based, not a score band: a 96-scoring pair with a colour conflict is Alternative, never Exact', () => {
    // Same category (70) + material 16 + formality 14 + title 11 = 111,
    // minus a colour conflict (−15) = 96. A pure score band would call 96
    // "Exact". The gates call it Alternative: the colour conflicts.
    const tier = tierForMatch({
      total: 96,
      dimensions: { category: 70, subcategory: 0, color: -15, material: 16, formality: 14, silhouette: 0, fuzzyTitle: 11, fitPenalty: 0 },
    });
    expect(tier).toBe('alternative');
  });

  it('tierForMatch: category-exact + colour agreement + no conflicts is Exact', () => {
    const tier = tierForMatch({
      total: 158,
      dimensions: { category: 70, subcategory: 25, color: 22, material: 16, formality: 14, silhouette: 0, fuzzyTitle: 11, fitPenalty: 0 },
    });
    expect(tier).toBe('exact');
  });

  it('tierForMatch: category-exact + no colour signal (0) + no conflicts is Close, not Exact', () => {
    const tier = tierForMatch({
      total: 97,
      dimensions: { category: 70, subcategory: 0, color: 0, material: 16, formality: 0, silhouette: 0, fuzzyTitle: 11, fitPenalty: 0 },
    });
    expect(tier).toBe('close');
  });

  it('tierForMatch: a related-category pair is Alternative', () => {
    const tier = tierForMatch({
      total: 93,
      dimensions: { category: 30, subcategory: 0, color: 22, material: 16, formality: 14, silhouette: 0, fuzzyTitle: 11, fitPenalty: 0 },
    });
    expect(tier).toBe('alternative');
  });

  it('tierForMatch: a guard-rejected pair (category 0) has no tier', () => {
    const tier = tierForMatch({
      total: 0,
      dimensions: { category: 0, subcategory: 0, color: 0, material: 0, formality: 0, silhouette: 0, fuzzyTitle: 0, fitPenalty: 0 },
    });
    expect(tier).toBeNull();
  });

  it('findBestClosetMatchWithTier: a genuine overcoat match is Exact', () => {
    const p = piece('Grey wool overcoat', { category: 'Coat', color: 'Grey', formality: 'Formal' });
    const item = closetItem({
      title: 'Grey wool overcoat',
      category: 'Coat',
      colorFamily: 'grey',
      material: 'wool',
      formality: 'Formal',
      subcategory: 'wool overcoat',
    });
    const result = findBestClosetMatchWithTier(p, [item]);
    expect(result?.item.id).toBe('item-1');
    expect(result?.tier).toBe('exact');
  });

  it('findBestClosetMatchWithTier: a same-category pair with no colour signal is Close', () => {
    const p = piece('Wool sweater', { category: 'Knitwear', color: '', formality: 'Casual' });
    const item = closetItem({
      title: 'Wool sweater',
      category: 'Knitwear',
      material: 'wool',
      formality: 'Casual',
    });
    const result = findBestClosetMatchWithTier(p, [item]);
    expect(result?.item.id).toBe('item-1');
    expect(result?.tier).toBe('close');
  });

  it('findBestClosetMatchWithTier: a related-category pair that passes is Alternative, not Exact', () => {
    const p = piece('Navy wool blazer', { category: 'Blazer', color: 'Navy', formality: 'Formal' });
    const item = closetItem({
      title: 'Navy wool jacket',
      category: 'Jacket',
      colorFamily: 'navy',
      material: 'wool',
      formality: 'Formal',
      subcategory: 'wool jacket',
    });
    const result = findBestClosetMatchWithTier(p, [item]);
    expect(result?.item.id).toBe('item-1');
    expect(result?.tier).toBe('alternative');
  });

  it('findBestClosetMatchWithTier: a 121-scoring pair with a colour conflict is Alternative, not Exact', () => {
    const p = piece('Charcoal wool blazer', { category: 'Blazer', color: 'Charcoal', formality: 'Formal' });
    const item = closetItem({
      title: 'Navy wool blazer',
      category: 'Blazer',
      colorFamily: 'navy',
      material: 'wool',
      formality: 'Formal',
      subcategory: 'wool blazer',
    });
    const result = findBestClosetMatchWithTier(p, [item]);
    expect(result?.item.id).toBe('item-1');
    expect(result?.tier).toBe('alternative');
  });

  it('findBestClosetMatchWithTier: the chukka→Chelsea pair is not Exact — it is not a match at all (guard)', () => {
    // The old scorer gave this pair 119/130 (~92%); a pure score band
    // would have labelled it Exact. The subtype guard rejects it, so it
    // returns null — no tier is claimed for a wrong garment.
    const p = piece('Brown suede chukka boots', { category: 'Boots', color: 'Brown', formality: 'Smart Casual' });
    const item = closetItem({
      title: 'Brown suede Chelsea boots',
      category: 'Boots',
      colorFamily: 'brown',
      material: 'suede',
      formality: 'Smart Casual',
    });
    expect(findBestClosetMatchWithTier(p, [item])).toBeNull();
  });
});

describe('findBestClosetMatchWithTier — genuinely tied candidates never claim false confidence (Project Rotation Package 7A.4)', () => {
  it('two identical closet items (a navy crew-neck sweater bought as a pair) tie at the same score — the tier is "alternative", never "exact"', () => {
    const p = piece('Navy crew-neck wool sweater', { category: 'Knitwear', color: 'Navy', formality: 'Smart Casual' });
    const twin1 = closetItem({ id: 'sweater-a', title: 'Navy crew-neck sweater', category: 'Knitwear', colorFamily: 'navy', material: 'wool', formality: 'Smart Casual' });
    const twin2 = closetItem({ id: 'sweater-b', title: 'Navy crew-neck sweater', category: 'Knitwear', colorFamily: 'navy', material: 'wool', formality: 'Smart Casual' });

    const result = findBestClosetMatchWithTier(p, [twin1, twin2]);
    expect(result).not.toBeNull();
    expect(result!.tier).toBe('alternative');
    // A real, usable match is still returned (one of the two) — ambiguity
    // demotes confidence, it never turns into "no match at all".
    expect(['sweater-a', 'sweater-b']).toContain(result!.item.id);
  });

  it('against the SAME two items, isFastPathEligible correctly refuses one-tap confirmation (routes to the checklist)', async () => {
    const { isFastPathEligible } = await import('@/lib/wear-tracking/week-wear-confirmation');
    const p = piece('Navy crew-neck wool sweater', { category: 'Knitwear', color: 'Navy', formality: 'Smart Casual' });
    const twin1 = closetItem({ id: 'sweater-a', title: 'Navy crew-neck sweater', category: 'Knitwear', colorFamily: 'navy', material: 'wool', formality: 'Smart Casual' });
    const twin2 = closetItem({ id: 'sweater-b', title: 'Navy crew-neck sweater', category: 'Knitwear', colorFamily: 'navy', material: 'wool', formality: 'Smart Casual' });
    const { item, tier } = findBestClosetMatchWithTier(p, [twin1, twin2])!;
    expect(isFastPathEligible([{ matchedClosetItem: item, matchTier: tier }])).toBe(false);
  });

  it('a single clear winner with no tie is unaffected — still "exact" when the gates say so', () => {
    const p = piece('Navy crew-neck wool sweater', { category: 'Knitwear', color: 'Navy', formality: 'Smart Casual' });
    const clearWinner = closetItem({ id: 'sweater-a', title: 'Navy crew-neck sweater', category: 'Knitwear', colorFamily: 'navy', material: 'wool', formality: 'Smart Casual' });
    const weakerCandidate = closetItem({ id: 'sweater-c', title: 'Grey ribbed sweater', category: 'Knitwear', colorFamily: 'grey', material: 'cotton', formality: 'Casual' });
    const result = findBestClosetMatchWithTier(p, [clearWinner, weakerCandidate]);
    expect(result!.tier).toBe('exact');
    expect(result!.item.id).toBe('sweater-a');
  });
});
