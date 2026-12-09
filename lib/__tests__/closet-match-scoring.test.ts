import { describe, expect, it } from 'vitest';

import { extractGarmentGroup, scoreCategory, scoreColor, scoreSilhouette, scoreSubcategory } from '../closet-match-scoring';
import type { ClosetItem } from '@/types/closet';
import type { OutfitPiece } from '@/types/look-request';

function closetItem(overrides: Partial<ClosetItem>): ClosetItem {
  return {
    id: 'item-1',
    title: 'Striped Crewneck Sweater',
    brand: null,
    size: null,
    category: 'Knitwear',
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

// Real, on-device-reported issue: a "grey cashmere turtleneck" recommendation
// matched a striped crewneck sweater — both fall into the same broad
// "knitwear" garment group, but the neckline materially changes the
// garment. DESIGN.md/the matching engine never checked this dimension.
describe('scoreCategory — neckline guard', () => {
  it('hard-rejects a turtleneck recommendation matched against a crewneck item (text-inference path)', () => {
    const result = scoreCategory(
      piece('Grey cashmere turtleneck sweater'),
      closetItem({ title: 'Striped Crewneck Sweater', category: 'Knitwear' }),
    );
    expect(result.score).toBe(0);
    expect(result.reasons[0]).toContain('neckline_guard');
  });

  it('hard-rejects the same mismatch even when the piece carries structured "Knitwear" metadata', () => {
    const result = scoreCategory(
      piece('Grey cashmere turtleneck sweater', { category: 'Knitwear', color: 'Grey', formality: 'Smart Casual' }),
      closetItem({ title: 'Striped Crewneck Sweater', category: 'Knitwear' }),
    );
    expect(result.score).toBe(0);
    expect(result.reasons[0]).toContain('neckline_guard');
  });

  it('still allows a genuine turtleneck-to-turtleneck match', () => {
    const result = scoreCategory(
      piece('Grey cashmere turtleneck'),
      closetItem({ title: 'Charcoal Merino Turtleneck', category: 'Knitwear' }),
    );
    expect(result.score).toBeGreaterThan(0);
  });

  it('still allows an ordinary sweater recommendation (no stated neckline) to match a crewneck item', () => {
    const result = scoreCategory(
      piece('Grey wool sweater'),
      closetItem({ title: 'Striped Crewneck Sweater', category: 'Knitwear' }),
    );
    expect(result.score).toBeGreaterThan(0);
  });
});

describe('extractGarmentGroup — turtleneck without the word "sweater"', () => {
  it('resolves "turtleneck" alone to the knitwear group', () => {
    expect(extractGarmentGroup('Navy wool turtleneck')).toBe('knitwear');
  });
});

describe('scoreCategory — footwear subtype guard (Item 2 P0)', () => {
  it('hard-rejects a chukka recommendation matched against Chelsea boots', () => {
    const result = scoreCategory(
      piece('Brown suede chukka boots', { category: 'Boots', color: 'Brown', formality: 'Smart Casual' }),
      closetItem({ title: 'Brown suede Chelsea boots', category: 'Boots' }),
    );
    expect(result.score).toBe(0);
    expect(result.reasons[0]).toContain('footwear_guard(chukka≠chelsea)');
  });

  it('hard-rejects a desert-boot recommendation matched against Chelsea boots', () => {
    const result = scoreCategory(
      piece('Brown suede desert boots', { category: 'Boots', color: 'Brown', formality: 'Smart Casual' }),
      closetItem({ title: 'Brown suede Chelsea boots', category: 'Boots' }),
    );
    expect(result.score).toBe(0);
    expect(result.reasons[0]).toContain('footwear_guard(chukka≠chelsea)');
  });

  it('does not reject chukka against desert boots — a desert boot IS a chukka-style boot', () => {
    const result = scoreCategory(
      piece('Brown suede chukka boots'),
      closetItem({ title: 'Brown suede desert boots', category: 'Boots' }),
    );
    expect(result.score).toBeGreaterThan(0);
  });

  it('does not reject a genuine chukka-to-chukka match', () => {
    const result = scoreCategory(
      piece('Brown suede chukka boots'),
      closetItem({ title: 'Tan suede chukka boots', category: 'Boots' }),
    );
    expect(result.score).toBeGreaterThan(0);
  });

  it('does not reject when the piece states no footwear subtype', () => {
    const result = scoreCategory(
      piece('Brown leather boots'),
      closetItem({ title: 'Brown suede Chelsea boots', category: 'Boots' }),
    );
    expect(result.score).toBeGreaterThan(0);
  });

  it('hard-rejects a loafer recommendation matched against oxford shoes', () => {
    const result = scoreCategory(
      piece('Black leather loafers'),
      closetItem({ title: 'Black leather oxford shoes', category: 'Shoes' }),
    );
    expect(result.score).toBe(0);
    expect(result.reasons[0]).toContain('footwear_guard(loafer≠oxford)');
  });
});

describe('scoreCategory — outerwear subtype guard (Item 2 P0)', () => {
  it('hard-rejects an overcoat recommendation matched against a field jacket', () => {
    const result = scoreCategory(
      piece('Grey wool-blend overcoat', { category: 'Coat', color: 'Grey', formality: 'Formal' }),
      closetItem({ title: 'Grey field-style jacket', category: 'Jacket' }),
    );
    expect(result.score).toBe(0);
    expect(result.reasons[0]).toContain('outerwear_guard(long-coat≠casual-jacket)');
  });

  it('hard-rejects an overcoat recommendation matched against a bomber jacket', () => {
    const result = scoreCategory(
      piece('Tan wool-blend overcoat', { category: 'Coat', color: 'Tan', formality: 'Formal' }),
      closetItem({ title: 'Beige bomber-style jacket', category: 'Jacket' }),
    );
    expect(result.score).toBe(0);
    expect(result.reasons[0]).toContain('outerwear_guard(long-coat≠casual-jacket)');
  });

  it('hard-rejects an overcoat recommendation matched against a sport coat', () => {
    const result = scoreCategory(
      piece('Charcoal wool-blend overcoat', { category: 'Coat', color: 'Charcoal', formality: 'Formal' }),
      closetItem({ title: 'Grey sport coat', category: 'Blazer' }),
    );
    expect(result.score).toBe(0);
    expect(result.reasons[0]).toContain('outerwear_guard(long-coat≠tailored)');
  });

  it('hard-rejects the same mismatch even when the piece is labelled Outerwear (the related-group rescue)', () => {
    const result = scoreCategory(
      piece('Grey wool-blend overcoat', { category: 'Outerwear', color: 'Grey', formality: 'Formal' }),
      closetItem({ title: 'Grey field-style jacket', category: 'Jacket' }),
    );
    expect(result.score).toBe(0);
    expect(result.reasons[0]).toContain('outerwear_guard');
  });

  it('does not reject a genuine overcoat-to-overcoat match', () => {
    const result = scoreCategory(
      piece('Grey wool-blend overcoat'),
      closetItem({ title: 'Charcoal wool overcoat', category: 'Coat' }),
    );
    expect(result.score).toBeGreaterThan(0);
  });

  it('does not reject when the piece states no outerwear subtype', () => {
    const result = scoreCategory(
      piece('Grey wool coat'),
      closetItem({ title: 'Grey field-style jacket', category: 'Jacket' }),
    );
    expect(result.score).toBeGreaterThan(0);
  });
});

describe('scoreCategory — trouser cut guard (Item 2 P0)', () => {
  it('hard-rejects chinos matched against cargo trousers', () => {
    const result = scoreCategory(
      piece('Charcoal slim-fit chinos', { category: 'Trousers', color: 'Charcoal', formality: 'Smart Casual' }),
      closetItem({ title: 'Olive green cargo trousers', category: 'Trousers' }),
    );
    expect(result.score).toBe(0);
    expect(result.reasons[0]).toContain('trouser_guard(chino≠cargo)');
  });

  it('does not reject a genuine chino-to-chino match', () => {
    const result = scoreCategory(
      piece('Charcoal slim-fit chinos'),
      closetItem({ title: 'Navy slim chinos', category: 'Trousers' }),
    );
    expect(result.score).toBeGreaterThan(0);
  });
});

describe('scoreSubcategory — mismatch penalty (Item 2 P0)', () => {
  it('penalises a clear subtype mismatch instead of scoring 0', () => {
    // Chinos vs cargo trousers: Jaccard 0.0 — the old add-only scoring let
    // the 70 category points carry this over the threshold on colour and
    // material alone.
    const result = scoreSubcategory(
      piece('Charcoal slim-fit chinos'),
      closetItem({ title: 'Olive green cargo trousers', category: 'Trousers', subcategory: 'cargo trousers' }),
    );
    expect(result.score).toBe(-15);
    expect(result.reasons[0]).toContain('sub:mismatch');
  });

  it('stays neutral for a partial overlap (0.20–0.28), not punished', () => {
    // Jaccard 1/5 = 0.20: one shared token ("grey") out of five — a weak
    // overlap, but not a clear mismatch, so it stays neutral.
    const result = scoreSubcategory(
      piece('Grey wool sweater'),
      closetItem({ title: 'Grey cotton shirt', category: 'Shirt', subcategory: 'grey cotton shirt' }),
    );
    expect(result.score).toBe(0);
  });

  it('stays neutral when the item has no subcategory to compare', () => {
    const result = scoreSubcategory(
      piece('Charcoal slim-fit chinos'),
      closetItem({ title: 'Olive green cargo trousers', category: 'Trousers', subcategory: null }),
    );
    expect(result.score).toBe(0);
  });
});

describe('scoreSilhouette — mismatch penalty (Item 2 P0)', () => {
  it('penalises a piece stating a different silhouette than the item has', () => {
    const result = scoreSilhouette(
      piece('Relaxed-fit wool trousers'),
      closetItem({ title: 'Slim wool trousers', category: 'Trousers', silhouette: 'slim' }),
    );
    expect(result.score).toBe(-8);
    expect(result.reasons[0]).toContain('sil:mismatch');
  });

  it('still rewards a matching silhouette', () => {
    const result = scoreSilhouette(
      piece('Slim-fit wool trousers'),
      closetItem({ title: 'Slim wool trousers', category: 'Trousers', silhouette: 'slim' }),
    );
    expect(result.score).toBe(8);
  });

  it('stays neutral when the piece states no silhouette at all', () => {
    const result = scoreSilhouette(
      piece('Wool trousers'),
      closetItem({ title: 'Slim wool trousers', category: 'Trousers', silhouette: 'slim' }),
    );
    expect(result.score).toBe(0);
  });
});

describe('scoreColor — split families: tan ≠ beige, charcoal ≠ grey (Item 2 P0)', () => {
  it('a tan piece against a beige-titled item stored as stone is a confirmed mismatch', () => {
    const result = scoreColor(
      piece('Tan wool-blend overcoat', { category: 'Coat', color: 'Tan', formality: 'Formal' }),
      closetItem({ title: 'Beige bomber-style jacket', category: 'Jacket', colorFamily: 'stone', material: 'wool' }),
    );
    expect(result.score).toBe(-15);
  });

  it('a tan piece against a tan-titled item stored as stone matches via the title', () => {
    const result = scoreColor(
      piece('Tan wool-blend overcoat', { category: 'Coat', color: 'Tan', formality: 'Formal' }),
      closetItem({ title: 'Tan wool overcoat', category: 'Coat', colorFamily: 'stone', material: 'wool' }),
    );
    expect(result.score).toBe(12);
  });

  it('a tan piece against a stone-stored item whose title names no colour is ambiguous, not a mismatch', () => {
    const result = scoreColor(
      piece('Tan wool-blend overcoat', { category: 'Coat', color: 'Tan', formality: 'Formal' }),
      closetItem({ title: 'Wool overcoat', category: 'Coat', colorFamily: 'stone', material: 'wool' }),
    );
    expect(result.score).toBe(0);
  });

  it('a charcoal piece against a grey-titled item stored as grey is a confirmed mismatch', () => {
    const result = scoreColor(
      piece('Charcoal wool-blend overcoat', { category: 'Coat', color: 'Charcoal', formality: 'Formal' }),
      closetItem({ title: 'Grey sport coat', category: 'Blazer', colorFamily: 'grey', material: 'wool' }),
    );
    expect(result.score).toBe(-15);
  });

  it('a charcoal piece against a charcoal-titled item stored as grey matches via the title', () => {
    const result = scoreColor(
      piece('Charcoal wool overcoat', { category: 'Coat', color: 'Charcoal', formality: 'Formal' }),
      closetItem({ title: 'Charcoal wool overcoat', category: 'Coat', colorFamily: 'grey', material: 'wool' }),
    );
    expect(result.score).toBe(12);
  });

  it('a grey piece against a grey-stored item still matches structurally', () => {
    const result = scoreColor(
      piece('Grey wool overcoat', { category: 'Coat', color: 'Grey', formality: 'Formal' }),
      closetItem({ title: 'Grey wool overcoat', category: 'Coat', colorFamily: 'grey', material: 'wool' }),
    );
    expect(result.score).toBe(22);
  });
});
