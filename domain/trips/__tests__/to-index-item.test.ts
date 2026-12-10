import { describe, expect, it } from 'vitest';

import { toIndexItem, type TripBuilderItem } from '../trips-closet-only';

// ── What this file is ───────────────────────────────────────────────────────
//
 // R5 dedup: `lib/closet-ai/closet-outfit-generation-service.ts` carried a
// byte-identical private copy of this function. The lib copy is deleted and
// its four call sites use this canonical one instead — this test pins the
// 9-field mapping first, so the consolidation is covered, not assumed.
// The divergent copy in `domain/outfits/closet-only-resolution.ts` is NOT
// covered here on purpose: it drops `silhouette`/`season`/`brand`, and
// unifying it would add three fields to the prompts — a behaviour change,
// not a dedup.

describe('toIndexItem', () => {
  const full: TripBuilderItem = {
    id: 'item-1',
    title: 'Navy Wool Blazer',
    category: 'Blazer',
    formality: 'Smart Casual',
    colorFamily: 'Navy',
    silhouette: 'Tailored',
    season: 'Fall',
    material: 'Wool',
    brand: 'Spier & Mackay',
  };

  it('maps all nine fields onto the prompt index shape', () => {
    expect(toIndexItem(full)).toEqual({
      id: 'item-1',
      name: 'Navy Wool Blazer',
      category: 'Blazer',
      color_family: 'Navy',
      formality: 'Smart Casual',
      silhouette: 'Tailored',
      season: 'Fall',
      material: 'Wool',
      brand: 'Spier & Mackay',
    });
  });

  it('normalizes missing optionals to null', () => {
    const sparse: TripBuilderItem = {
      id: 'item-2',
      title: 'White Tee',
      category: 'T-Shirt',
    };
    expect(toIndexItem(sparse)).toEqual({
      id: 'item-2',
      name: 'White Tee',
      category: 'T-Shirt',
      color_family: null,
      formality: null,
      silhouette: null,
      season: null,
      material: null,
      brand: null,
    });
  });

  it('turns an empty brand into null (||, not ??)', () => {
    expect(toIndexItem({ ...full, brand: '' }).brand).toBeNull();
  });
});
