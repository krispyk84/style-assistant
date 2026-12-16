import { describe, expect, it } from 'vitest';

import { buildAnatomyPieces } from '@/lib/outfit-anatomy';
import { buildLookRecommendationFromClosetOutfit } from '@/lib/closet-outfit-to-recommendation';
import type { ClosetGeneratedOutfit } from '@/types/api';
import type { ClosetItem } from '@/types/closet';
import type { LookRecommendation } from '@/types/look-request';
import { buildLabeledPieces } from '../look-result-card-helpers';

function fakeItem(partial: Partial<ClosetItem> & { id: string; category: string }): ClosetItem {
  return {
    title: 'Item',
    brand: '',
    size: '',
    uploadedImageUrl: null,
    sketchImageUrl: null,
    sketchStatus: 'ready',
    savedAt: '',
    updatedAt: '',
    ...partial,
  };
}

function fakeOutfit(items: ClosetItem[]): ClosetGeneratedOutfit {
  return {
    id: 'outfit-1',
    title: 'Olive layers',
    whyItWorks: 'A coherent, considered combination.',
    items,
    framework: { frameworkLabel: 'Smart Casual', slots: [] },
    feedbackId: 'fb-1',
    feedback: null,
    sketchJobId: 'job-1',
    sketchStatus: 'pending',
    sketchImageUrl: null,
  };
}

function fakeRecommendation(overrides: Partial<LookRecommendation> = {}): LookRecommendation {
  return {
    tier: 'smart-casual',
    title: 'Olive layers',
    anchorItem: '',
    keyPieces: [],
    shoes: [],
    accessories: [],
    fitNotes: [],
    whyItWorks: 'A coherent, considered combination.',
    stylingDirection: '',
    detailNotes: [],
    sketchStatus: 'ready',
    sketchImageUrl: null,
    ...overrides,
  } as unknown as LookRecommendation;
}

describe('buildLabeledPieces — Build from closet (03.6 #2/#3/#5)', () => {
  it('emits no anchor row for an unanchored outfit, and every piece resolves to its real item by id with its real photo', () => {
    const items = [
      fakeItem({ id: 'polo-1', category: 'Polo', title: 'Ivory Knit Polo', sketchImageUrl: 'https://example.com/polo.png' }),
      fakeItem({ id: 'trousers-1', category: 'Trousers', title: 'Navy Trousers', sketchImageUrl: 'https://example.com/trousers.png' }),
      fakeItem({ id: 'shoes-1', category: 'Shoes', title: 'White Leather Sneakers', sketchImageUrl: 'https://example.com/shoes.png' }),
    ];
    const recommendation = buildLookRecommendationFromClosetOutfit(fakeOutfit(items), 'smart-casual');
    const pieces = buildLabeledPieces(recommendation, items);

    expect(pieces.some((p) => p.isAnchor)).toBe(false);
    expect(pieces.map((p) => p.matchedClosetItem?.id)).toEqual(['polo-1', 'trousers-1', 'shoes-1']);
    expect(pieces.map((p) => p.confidencePercent)).toEqual([100, 100, 100]);

    // #5: the first piece's tile shows its real wardrobe photo (not a
    // category illustration, not null) — the old fabricated anchor used to
    // de-dup this piece out of the grid so its photo appeared nowhere.
    const anatomy = buildAnatomyPieces(pieces, undefined, true);
    expect(anatomy[0]!.imageUrl).toBe('https://example.com/polo.png');
    expect(anatomy[0]!.isOwned).toBe(true);
    expect(anatomy[0]!.isDirectReference).toBe(true);
  });

  it('resolves by direct id even when the piece text exactly matches a different wardrobe item’s title (#2)', () => {
    const items = [
      fakeItem({ id: 'a', category: 'Shirt', title: 'White Cotton Shirt' }),
      fakeItem({ id: 'b', category: 'Shirt', title: 'Off-White Linen Shirt', sketchImageUrl: 'https://example.com/linen.png' }),
    ];
    const recommendation = fakeRecommendation({
      keyPieces: [{
        display_name: 'White Cotton Shirt',
        metadata: { category: 'Shirt', color: 'White', formality: 'Smart Casual', closetItemId: 'b' },
      }],
      closetItemIds: ['a', 'b'],
    });
    const [piece] = buildLabeledPieces(recommendation, items);

    // A title re-match would confidently pick item 'a' (exact title match).
    // The piece IS item 'b' — the carried id wins.
    expect(piece!.matchedClosetItem?.id).toBe('b');
    expect(piece!.confidencePercent).toBe(100);
  });

  it('falls back to fuzzy matching when the carried id is stale (item deleted since generation)', () => {
    const items = [fakeItem({ id: 'a', category: 'Shirt', title: 'White Cotton Shirt' })];
    const recommendation = fakeRecommendation({
      keyPieces: [{
        display_name: 'White Cotton Shirt',
        metadata: { category: 'Shirt', color: 'White', formality: 'Smart Casual', closetItemId: 'gone' },
      }],
      closetItemIds: ['gone'],
    });
    const [piece] = buildLabeledPieces(recommendation, items);
    expect(piece!.matchedClosetItem?.id).toBe('a');
  });

  it('still emits a real anchor row first when the outfit genuinely has a starting piece (#3)', () => {
    const items = [
      fakeItem({ id: 'blazer-1', category: 'Blazer', title: 'Navy Blazer', sketchImageUrl: 'https://example.com/blazer.png' }),
      fakeItem({ id: 'trousers-1', category: 'Trousers', title: 'Grey Trousers' }),
    ];
    const recommendation = fakeRecommendation({
      anchorItem: 'Navy Blazer',
      keyPieces: [
        { display_name: 'Navy Blazer', metadata: { category: 'Blazer', color: 'Navy', formality: 'Smart Casual' } },
        { display_name: 'Grey Trousers', metadata: { category: 'Trousers', color: 'Grey', formality: 'Smart Casual' } },
      ],
    });
    const pieces = buildLabeledPieces(recommendation, items, undefined, undefined, 'blazer-1');

    expect(pieces[0]!.isAnchor).toBe(true);
    expect(pieces[0]!.value).toBe('Navy Blazer');
    expect(pieces[0]!.matchedClosetItem?.id).toBe('blazer-1');
    expect(pieces[0]!.confidencePercent).toBe(100);
    // The anchor is de-duped from the key pieces — it appears once.
    expect(pieces.map((p) => p.value)).toEqual(['Navy Blazer', 'Grey Trousers']);
  });

  it('emits no anchor row when the only anchor text is a generic fallback', () => {
    const recommendation = fakeRecommendation({ anchorItem: '' });
    const pieces = buildLabeledPieces(recommendation, [], undefined, 'Anchor item not provided');
    expect(pieces).toEqual([]);
  });
});

describe('buildLabeledPieces — Project Rotation Package 6, enforcement point 2 (matched-item availability)', () => {
  it('a matched item currently sent out carries its availability state; a plainly available match carries none', () => {
    const items = [
      fakeItem({ id: 'polo-1', category: 'Polo', title: 'Ivory Knit Polo', availabilityStatus: 'at-cleaner', expectedAvailableAt: '2099-01-01' } as Partial<ClosetItem> & { id: string; category: string }),
      fakeItem({ id: 'trousers-1', category: 'Trousers', title: 'Navy Trousers' }),
    ];
    const recommendation = buildLookRecommendationFromClosetOutfit(fakeOutfit(items), 'smart-casual');
    const pieces = buildLabeledPieces(recommendation, items);

    expect(pieces[0]!.matchedItemAvailabilityState).toBe('expected-return'); // sent out, WITH a known future return date
    expect(pieces[1]!.matchedItemAvailabilityState).toBeNull();
  });

  it('never excludes an unavailable item from matching — it is still matched and returned, just carrying the extra state', () => {
    const items = [fakeItem({ id: 'polo-1', category: 'Polo', title: 'Ivory Knit Polo', manualAvailabilityOverride: 'unavailable' } as Partial<ClosetItem> & { id: string; category: string })];
    const recommendation = buildLookRecommendationFromClosetOutfit(fakeOutfit(items), 'smart-casual');
    const [piece] = buildLabeledPieces(recommendation, items);
    expect(piece!.matchedClosetItem?.id).toBe('polo-1');
    expect(piece!.matchedItemAvailabilityState).toBe('manually-unavailable');
  });

  it('an anchor resolved to a real closet item also carries its availability state', () => {
    const items = [fakeItem({ id: 'blazer-1', category: 'Blazer', title: 'Navy Blazer', availabilityStatus: 'in-care' } as Partial<ClosetItem> & { id: string; category: string })];
    const recommendation = fakeRecommendation({
      anchorItem: 'Navy Blazer',
      keyPieces: [{ display_name: 'Navy Blazer', metadata: { category: 'Blazer', color: 'Navy', formality: 'Smart Casual' } }],
    });
    const pieces = buildLabeledPieces(recommendation, items, undefined, undefined, 'blazer-1');
    expect(pieces[0]!.isAnchor).toBe(true);
    expect(pieces[0]!.matchedItemAvailabilityState).toBe('mandatory-care-outstanding');
  });
});
