import { describe, expect, it } from 'vitest';

import { buildOutfitHeadline } from '../outfit-utils';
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

describe('buildOutfitHeadline', () => {
  it('derives a bare shortened anchor — no ", styled." suffix (Item 3, Dec 9)', () => {
    expect(buildOutfitHeadline(rec({ anchorItem: 'Stone bomber jacket' }))).toBe('Stone bomber');
  });

  it('keeps a short anchor name whole', () => {
    expect(buildOutfitHeadline(rec({ anchorItem: 'Navy blazer' }))).toBe('Navy blazer');
  });

  it('does not drop a non-generic trailing word — "Navy long sleeve" stays whole', () => {
    // The old builder dropped ANY trailing word on a 3-word anchor, which
    // would headline this outfit "Navy long". "Sleeve" is the garment's
    // name, not a generic suffix.
    expect(buildOutfitHeadline(rec({ anchorItem: 'Navy long sleeve' }))).toBe('Navy long sleeve');
  });

  // 03.6 #4 — corrected 2026-12-07: the old regex fallback turned an
  // unanchored title ("<mood> <tier> with a/an/the <item>") into
  // "<item>, styled.", fabricating an anchor-based title for an outfit
  // composed from scratch. An unanchored outfit's title is its own title.
  it('returns an unanchored outfit’s own title untouched — no fabricated anchor title', () => {
    expect(buildOutfitHeadline(rec({ title: 'Smart casual with a white shirt' }))).toBe(
      'Smart casual with a white shirt',
    );
  });

  it('returns a plain unanchored title untouched', () => {
    expect(buildOutfitHeadline(rec({ title: 'Olive layers' }))).toBe('Olive layers');
  });

  it('treats a whitespace-only anchor as no anchor', () => {
    expect(buildOutfitHeadline(rec({ anchorItem: '   ', title: 'Olive layers' }))).toBe('Olive layers');
  });

  // Project Swiss, Phase 02B physical-device follow-up (Dec 2026): an
  // unanchored AI title in the decorative "<mood/tier>—<theme>" shape read
  // as long and got truncated on Home — shorten to the theme half, same
  // trailing-generic-word-drop + sentence-case convention as the anchor
  // branch, rather than relying on numberOfLines to clip it.
  it('shortens a dashed "<mood/tier>—<theme>" unanchored title to its theme half', () => {
    expect(buildOutfitHeadline(rec({ title: 'Modern Business—Olive & Earth Tones' }))).toBe('Olive & earth.');
  });

  it('recognizes an en dash or a spaced hyphen as the same separator', () => {
    expect(buildOutfitHeadline(rec({ title: 'Modern Business–Olive & Earth Tones' }))).toBe('Olive & earth.');
    expect(buildOutfitHeadline(rec({ title: 'Modern Business - Olive & Earth Tones' }))).toBe('Olive & earth.');
  });

  // Item 3 — Home and Week render the SAME title for the same outfit:
  // both surfaces derive their headline from this one builder (Home hero
  // title, Week row title). The Dec 9 case: the Wed outfit's anchor is
  // "Navy long sleeve", so both show "Navy long sleeve" — never
  // "Navy long sleeve, styled." on one and "Navy long sleeve" on the other.
  it('Home and Week agree: the Dec 9 outfit headlines as "Navy long sleeve" on both', () => {
    const dec9 = rec({ anchorItem: 'Navy long sleeve', title: 'Navy long sleeve' });
    const homeTitle = buildOutfitHeadline(dec9);
    const weekTitle = buildOutfitHeadline(dec9);
    expect(homeTitle).toBe('Navy long sleeve');
    expect(weekTitle).toBe(homeTitle);
    expect(homeTitle).not.toContain('styled');
  });
});
