import { describe, expect, it } from 'vitest';

import { buildEditorialOutfitTitle } from '../outfit-utils';
import type { LookRecommendation } from '@/types/look-request';

function rec(overrides: Partial<LookRecommendation> = {}): LookRecommendation {
  return {
    tier: 'smart-casual',
    title: 'Weekend Look',
    anchorItem: '',
    keyPieces: [],
    shoes: [],
    accessories: [],
    fitNotes: [],
    whyItWorks: '',
    stylingDirection: '',
    detailNotes: [],
    sketchStatus: 'ready',
    sketchImageUrl: null,
    ...overrides,
  } as unknown as LookRecommendation;
}

describe('buildEditorialOutfitTitle', () => {
  it('derives "<piece>, styled." from a real anchor', () => {
    expect(buildEditorialOutfitTitle(rec({ anchorItem: 'Stone bomber jacket' }))).toBe('Stone bomber, styled.');
  });

  it('keeps a short anchor name whole', () => {
    expect(buildEditorialOutfitTitle(rec({ anchorItem: 'Navy blazer' }))).toBe('Navy blazer, styled.');
  });

  // 03.6 #4 — corrected 2026-12-07: the old regex fallback turned an
  // unanchored title ("<mood> <tier> with a/an/the <item>") into
  // "<item>, styled.", fabricating an anchor-based title for an outfit
  // composed from scratch. An unanchored outfit's title is its own title.
  it('returns an unanchored outfit’s own title untouched — no fabricated anchor title', () => {
    expect(buildEditorialOutfitTitle(rec({ title: 'Smart casual with a white shirt' }))).toBe(
      'Smart casual with a white shirt',
    );
  });

  it('returns a plain unanchored title untouched', () => {
    expect(buildEditorialOutfitTitle(rec({ title: 'Olive layers' }))).toBe('Olive layers');
  });

  it('treats a whitespace-only anchor as no anchor', () => {
    expect(buildEditorialOutfitTitle(rec({ anchorItem: '   ', title: 'Olive layers' }))).toBe('Olive layers');
  });
});
