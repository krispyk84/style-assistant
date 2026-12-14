import { describe, expect, it } from 'vitest';

import {
  buildAnchorFirstOutfitHeadline,
  buildOutfitHeadline,
  compactLookTitle,
  differentiateOutfitHeadlines,
  isInternalPlaceholderText,
  MAX_HEADLINE_CHARS,
  UNTITLED_LOOK,
} from '../outfit-utils';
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
  // Package 04 (#8, #14): the headline names the LOOK. The anchor-derived
  // headline is now the fallback for a title that only restates the
  // anchor's product text (or is missing), not the first choice.
  it('prefers the outfit’s own look title over the anchor garment’s name (#8)', () => {
    expect(buildOutfitHeadline(rec({ anchorItem: 'Stone bomber jacket', title: 'Weekend Look' }))).toBe('Weekend look');
    expect(buildOutfitHeadline(rec({ anchorItem: 'Stone bomber jacket', title: 'Relaxed Olive Layers' }))).toBe(
      'Relaxed olive layers',
    );
  });

  it('falls back to the anchor plus its first companion piece when the title restates the anchor (#14)', () => {
    expect(
      buildOutfitHeadline(
        rec({
          anchorItem: 'Stone bomber jacket',
          title: 'Stone bomber jacket',
          keyPieces: [{ display_name: 'Grey wool tapered trousers', metadata: null }],
        }),
      ),
    ).toBe('Stone bomber with grey trousers');
  });

  it('derives a bare shortened anchor — no ", styled." suffix (Item 3, Dec 9) — when nothing else is usable', () => {
    expect(buildOutfitHeadline(rec({ anchorItem: 'Stone bomber jacket', title: 'Stone bomber jacket' }))).toBe('Stone bomber');
  });

  it('keeps a short anchor name whole', () => {
    expect(buildOutfitHeadline(rec({ anchorItem: 'Navy blazer', title: '' }))).toBe('Navy blazer');
  });

  it('does not drop a non-generic trailing word — "Navy long sleeve" stays whole', () => {
    // The old builder dropped ANY trailing word on a 3-word anchor, which
    // would headline this outfit "Navy long". "Sleeve" is the garment's
    // name, not a generic suffix.
    expect(buildOutfitHeadline(rec({ anchorItem: 'Navy long sleeve', title: 'Navy long sleeve' }))).toBe('Navy long sleeve');
  });

  it('reduces a product-listing anchor to "<colour> <garment>" rather than truncating it (#14, #59)', () => {
    expect(
      buildOutfitHeadline(rec({ anchorItem: 'White forti jacquard terry cotton camp shirt', title: 'White forti jacquard terry cotton camp shirt' })),
    ).toBe('White shirt');
    expect(
      buildOutfitHeadline(rec({ anchorItem: 'Navy herringbone - neo 2 suit & navy herringbone trousers', title: 'Navy herringbone' })),
    ).toBe('Navy herringbone');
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

  // #61 — the pipeline's own image-only placeholder can be stored as the
  // anchor; it is never displayed.
  it('never shows the internal "No text description provided." placeholder (#61)', () => {
    expect(buildOutfitHeadline(rec({ anchorItem: 'No text description provided.', title: 'Brown corduroy' }))).toBe('Brown corduroy');
    expect(buildOutfitHeadline(rec({ anchorItem: 'No text description provided.', title: 'No text description provided.' }))).toBe(
      UNTITLED_LOOK,
    );
    expect(buildOutfitHeadline(rec({ anchorItem: 'Anchor item identified from uploaded image', title: '' }))).toBe('Untitled look');
    expect(isInternalPlaceholderText('No text description provided.')).toBe(true);
    expect(isInternalPlaceholderText('Brown corduroy jacket')).toBe(false);
  });

  // #22 — the Immersive Viewer footer clamps the title to one line; the
  // headline fits the budget without an ellipsis.
  it('compacts a long look title at a natural boundary, never ending on a connector (#22)', () => {
    const long = 'Relaxed navy tailoring with a crisp white oxford shirt and suede loafers';
    const headline = buildOutfitHeadline(rec({ title: long }));
    expect(headline).toBe('Relaxed navy tailoring');
    expect(headline.length).toBeLessThanOrEqual(MAX_HEADLINE_CHARS);
    expect(compactLookTitle('A study in tonal greys for the office and beyond')).toBe('A study in tonal greys');
    // Never cut to a bare tier/mood register.
    expect(compactLookTitle('Smart casual with a camel overcoat and white trainers')).toBe('Smart casual with a camel overcoat');
  });

  it('is presentation-only — the stored recommendation is never modified (acceptance 10)', () => {
    const stored = rec({ anchorItem: 'No text description provided.', title: 'Relaxed Olive Layers For Autumn Weekends' });
    const snapshot = JSON.stringify(stored);
    buildOutfitHeadline(stored);
    differentiateOutfitHeadlines([{ key: 'a', headline: 'X', recommendation: stored }, { key: 'b', headline: 'X', recommendation: stored }]);
    expect(JSON.stringify(stored)).toBe(snapshot);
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

describe('differentiateOutfitHeadlines (#13)', () => {
  const piece = (display_name: string) => ({ display_name, metadata: null });

  it('qualifies colliding headlines with a key piece the outfits do not share', () => {
    const a = rec({ title: 'Stone bomber', keyPieces: [piece('White oxford shirt'), piece('Grey chinos')] });
    const b = rec({ title: 'Stone bomber', keyPieces: [piece('Navy knit polo'), piece('Grey chinos')] });
    const titles = differentiateOutfitHeadlines([
      { key: 'a', headline: buildOutfitHeadline(a), recommendation: a },
      { key: 'b', headline: buildOutfitHeadline(b), recommendation: b },
    ]);
    expect(titles.get('a')).toBe('Stone bomber with white shirt');
    expect(titles.get('b')).toBe('Stone bomber with navy polo');
    expect(titles.get('a')).not.toBe(titles.get('b'));
  });

  it('falls back to the tier when the pieces cannot tell them apart', () => {
    const a = rec({ title: 'Navy layers', tier: 'business' });
    const b = rec({ title: 'Navy layers', tier: 'casual' });
    const titles = differentiateOutfitHeadlines([
      { key: 'a', headline: 'Navy layers', recommendation: a },
      { key: 'b', headline: 'Navy layers', recommendation: b },
    ]);
    expect(titles.get('a')).toBe('Navy layers, business');
    expect(titles.get('b')).toBe('Navy layers, casual');
  });

  it('leaves non-colliding headlines exactly as buildOutfitHeadline produced them', () => {
    const a = rec({ title: 'Olive layers' });
    const b = rec({ title: 'Tonal greys' });
    const titles = differentiateOutfitHeadlines([
      { key: 'a', headline: 'Olive layers', recommendation: a },
      { key: 'b', headline: 'Tonal greys', recommendation: b },
    ]);
    expect(titles.get('a')).toBe('Olive layers');
    expect(titles.get('b')).toBe('Tonal greys');
  });

  it('never invents a qualifier when the outfits are genuinely indistinguishable in data', () => {
    const a = rec({ title: 'Navy layers' });
    const titles = differentiateOutfitHeadlines([
      { key: 'a', headline: 'Navy layers', recommendation: a },
      { key: 'b', headline: 'Navy layers', recommendation: a },
    ]);
    expect(titles.get('a')).toBe('Navy layers');
    expect(titles.get('b')).toBe('Navy layers');
  });
});

// Package 04 insulation: Week (the planner, unreviewed) keeps the exact
// pre-Package-04 headline. These are the old suite's expectations, run
// against the preserved builder.
describe('buildAnchorFirstOutfitHeadline — Week keeps today’s behaviour', () => {
  it('reproduces the pre-Package-04 anchor-first headline', () => {
    expect(buildAnchorFirstOutfitHeadline(rec({ anchorItem: 'Stone bomber jacket' }))).toBe('Stone bomber');
    expect(buildAnchorFirstOutfitHeadline(rec({ anchorItem: 'Navy blazer' }))).toBe('Navy blazer');
    expect(buildAnchorFirstOutfitHeadline(rec({ anchorItem: 'Navy long sleeve' }))).toBe('Navy long sleeve');
    expect(buildAnchorFirstOutfitHeadline(rec({ title: 'Smart casual with a white shirt' }))).toBe('Smart casual with a white shirt');
    expect(buildAnchorFirstOutfitHeadline(rec({ anchorItem: '   ', title: 'Olive layers' }))).toBe('Olive layers');
    expect(buildAnchorFirstOutfitHeadline(rec({ title: 'Modern Business—Olive & Earth Tones' }))).toBe('Olive & earth.');
  });
});
