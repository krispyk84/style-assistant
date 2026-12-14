import { describe, expect, it } from 'vitest';

import {
  GARMENT_ILLUSTRATION_KEYS,
  ILLUSTRATION_CANVAS_SHARE,
  illustrationCanvasShare,
  resolveGarmentIllustrationKey,
  SMALL_ACCESSORY_CANVAS_SHARE,
} from '../garment-illustration';
import type { ClosetItem } from '@/types/closet';

function closetItem(overrides: Partial<ClosetItem>): ClosetItem {
  return {
    id: 'item-1',
    title: 'Item',
    brand: '',
    size: '',
    category: 'Shirt',
    uploadedImageUrl: null,
    sketchImageUrl: null,
    sketchStatus: 'ready',
    savedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('resolveGarmentIllustrationKey', () => {
  it('prefers a matched ClosetItem real category over free text', () => {
    const key = resolveGarmentIllustrationKey({
      matchedClosetItem: closetItem({ category: 'Sneakers' }),
      name: 'Ivory knit polo', // deliberately mismatched text — the real item category should win
    });
    expect(key).toBe('sneakers');
  });

  it('falls back to free-text keyword matching when no matched item exists', () => {
    // Note: "knit polo shirt" resolves to the 'shirt' group — the shared
    // taxonomy (lib/closet-match-taxonomy.ts) checks 'shirt' before 'polo'
    // and both groups legitimately match the substring "shirt". Reused
    // verbatim from the closet-matching engine rather than special-cased
    // here, since this illustration lookup isn't the place to alter that
    // engine's own disambiguation order.
    expect(resolveGarmentIllustrationKey({ name: 'Textured off-white knit polo shirt' })).toBe('shirt');
    expect(resolveGarmentIllustrationKey({ name: 'Navy pique polo' })).toBe('polo');
    expect(resolveGarmentIllustrationKey({ name: 'Navy chore jacket' })).toBe('jacket');
    expect(resolveGarmentIllustrationKey({ name: 'White leather sneakers' })).toBe('sneakers');
  });

  it('splits pocket squares out from the shared "tie" keyword bucket', () => {
    expect(resolveGarmentIllustrationKey({ name: 'Silk pocket square' })).toBe('pocket-square');
    expect(resolveGarmentIllustrationKey({ name: 'Navy silk tie' })).toBe('tie');
  });

  it('falls back to the coarse slot label when no category or recognizable text exists', () => {
    expect(resolveGarmentIllustrationKey({ name: 'Mystery Item', label: 'Outerwear' })).toBe('jacket');
    expect(resolveGarmentIllustrationKey({ name: 'Mystery Item', label: 'Shoes' })).toBe('formal_shoes');
  });

  it('falls back to "other" when nothing resolves', () => {
    expect(resolveGarmentIllustrationKey({})).toBe('other');
    expect(resolveGarmentIllustrationKey({ name: 'Unrecognizable garment description' })).toBe('other');
  });

  it('every declared illustration key is distinct', () => {
    expect(new Set(GARMENT_ILLUSTRATION_KEYS).size).toBe(GARMENT_ILLUSTRATION_KEYS.length);
  });
});

// Project Swiss Package 04 (#19): small accessories never render as an
// oversized icon; garments keep the established 56% canvas share.
describe('illustrationCanvasShare', () => {
  it('keeps garments at the established 56% share', () => {
    expect(illustrationCanvasShare('blazer')).toBe(ILLUSTRATION_CANVAS_SHARE);
    expect(illustrationCanvasShare('trousers')).toBe(0.56);
    expect(illustrationCanvasShare('other')).toBe(0.56);
  });

  it('renders small accessories (the reviewed belt and pocket square) at a smaller share of the same canvas', () => {
    for (const key of ['belt', 'pocket-square', 'watch', 'tie', 'sunglasses', 'socks'] as const) {
      expect(illustrationCanvasShare(key)).toBe(SMALL_ACCESSORY_CANVAS_SHARE);
    }
    expect(SMALL_ACCESSORY_CANVAS_SHARE).toBeLessThan(ILLUSTRATION_CANVAS_SHARE);
  });

  it('resolves an unmatched belt / pocket square to its own category illustration, not the generic fallback', () => {
    expect(resolveGarmentIllustrationKey({ name: 'Brown leather belt' })).toBe('belt');
    expect(resolveGarmentIllustrationKey({ name: 'Patterned silk pocket square' })).toBe('pocket-square');
  });
});
