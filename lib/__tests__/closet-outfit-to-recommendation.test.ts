import { describe, expect, it } from 'vitest';

import { buildLookRecommendationFromClosetOutfit } from '../closet-outfit-to-recommendation';
import type { ClosetGeneratedOutfit } from '@/types/api';
import type { ClosetItem } from '@/types/closet';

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

describe('buildLookRecommendationFromClosetOutfit', () => {
  it('sets closetItemIds to every real item id — the signal that suppresses match captions', () => {
    const items = [
      fakeItem({ id: 'a', category: 'Blazer', title: 'Olive blazer' }),
      fakeItem({ id: 'b', category: 'Trousers', title: 'Navy trousers' }),
      fakeItem({ id: 'c', category: 'Shoes', title: 'Brown loafers' }),
      fakeItem({ id: 'd', category: 'Watch', title: 'Steel watch' }),
    ];
    const recommendation = buildLookRecommendationFromClosetOutfit(fakeOutfit(items), 'smart-casual');
    expect(recommendation.closetItemIds).toEqual(['a', 'b', 'c', 'd']);
  });

  it('classifies footwear and accessories separately from key pieces', () => {
    const items = [
      fakeItem({ id: 'a', category: 'Blazer', title: 'Olive blazer' }),
      fakeItem({ id: 'b', category: 'Trousers', title: 'Navy trousers' }),
      fakeItem({ id: 'c', category: 'Boots', title: 'Brown boots' }),
      fakeItem({ id: 'd', category: 'Bag', title: 'Black tote' }),
      fakeItem({ id: 'e', category: 'Watch', title: 'Steel watch' }),
    ];
    const recommendation = buildLookRecommendationFromClosetOutfit(fakeOutfit(items), 'smart-casual');
    expect(recommendation.keyPieces.map((p) => p.display_name)).toEqual(['Olive blazer', 'Navy trousers']);
    expect(recommendation.shoes.map((p) => p.display_name)).toEqual(['Brown boots']);
    expect(recommendation.accessories.map((p) => p.display_name)).toEqual(['Black tote', 'Steel watch']);
  });

  // 03.6 #3/#4 — corrected 2026-12-07: these tests previously pinned the
  // fabricated anchor ("first key piece becomes the starting piece", title
  // fallback). A from-scratch closet outfit has no explicit starting piece;
  // fabricating one produced a "Starting Piece" row, an anchor-based title,
  // and an anchor tile with no image while the real first piece was
  // de-duped out of the grid. The adapter now reports the outfit as
  // unanchored; buildLabeledPieces emits no anchor row and
  // buildOutfitHeadline returns the outfit's own title.
  it('leaves anchorItem empty — a from-scratch closet outfit has no starting piece', () => {
    const items = [
      fakeItem({ id: 'a', category: 'Blazer', title: 'Olive blazer' }),
      fakeItem({ id: 'b', category: 'Trousers', title: 'Navy trousers' }),
    ];
    const recommendation = buildLookRecommendationFromClosetOutfit(fakeOutfit(items), 'business');
    expect(recommendation.anchorItem).toBe('');
  });

  it('leaves anchorItem empty even when every item is footwear/accessory', () => {
    const items = [fakeItem({ id: 'c', category: 'Shoes', title: 'Brown loafers' })];
    const outfit = fakeOutfit(items);
    const recommendation = buildLookRecommendationFromClosetOutfit(outfit, 'casual');
    expect(recommendation.anchorItem).toBe('');
  });

  it('tags every synthesized piece with its real wardrobe item id (03.6 #2)', () => {
    const items = [
      fakeItem({ id: 'a', category: 'Blazer', title: 'Olive blazer' }),
      fakeItem({ id: 'b', category: 'Trousers', title: 'Navy trousers' }),
      fakeItem({ id: 'c', category: 'Shoes', title: 'Brown loafers' }),
      fakeItem({ id: 'd', category: 'Watch', title: 'Steel watch' }),
    ];
    const recommendation = buildLookRecommendationFromClosetOutfit(fakeOutfit(items), 'smart-casual');
    expect(recommendation.keyPieces.map((p) => p.metadata?.closetItemId)).toEqual(['a', 'b']);
    expect(recommendation.shoes.map((p) => p.metadata?.closetItemId)).toEqual(['c']);
    expect(recommendation.accessories.map((p) => p.metadata?.closetItemId)).toEqual(['d']);
  });

  it('preserves the requested tier, title, whyItWorks, and sketch state', () => {
    const outfit = fakeOutfit([fakeItem({ id: 'a', category: 'Trousers', title: 'Navy trousers' })]);
    const recommendation = buildLookRecommendationFromClosetOutfit(outfit, 'business');
    expect(recommendation.tier).toBe('business');
    expect(recommendation.title).toBe(outfit.title);
    expect(recommendation.whyItWorks).toBe(outfit.whyItWorks);
    expect(recommendation.sketchStatus).toBe('pending');
    expect(recommendation.framework).toBe(outfit.framework);
  });
});
