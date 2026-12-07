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

  it('uses the first key piece as the anchor/starting-piece text', () => {
    const items = [
      fakeItem({ id: 'a', category: 'Blazer', title: 'Olive blazer' }),
      fakeItem({ id: 'b', category: 'Trousers', title: 'Navy trousers' }),
    ];
    const recommendation = buildLookRecommendationFromClosetOutfit(fakeOutfit(items), 'business');
    expect(recommendation.anchorItem).toBe('Olive blazer');
  });

  it('falls back to the outfit title as anchorItem when every item is footwear/accessory', () => {
    const items = [fakeItem({ id: 'c', category: 'Shoes', title: 'Brown loafers' })];
    const outfit = fakeOutfit(items);
    const recommendation = buildLookRecommendationFromClosetOutfit(outfit, 'casual');
    expect(recommendation.anchorItem).toBe('Brown loafers');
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
