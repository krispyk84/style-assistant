import { describe, expect, it } from 'vitest';

import { buildAnatomyPieces, describeAvailabilityCaption, isEntirelyOwned } from '../outfit-anatomy';
import type { LabeledPiece } from '../outfit-piece-display';
import type { ClosetItem } from '@/types/closet';

function closetItem(overrides: Partial<ClosetItem>): ClosetItem {
  return {
    id: 'item-1',
    title: 'Ivory Knit Polo',
    brand: 'Uniqlo',
    size: 'M',
    category: 'Polo',
    uploadedImageUrl: null,
    sketchImageUrl: 'https://example.com/sketch.png',
    sketchStatus: 'ready',
    savedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function piece(overrides: Partial<LabeledPiece>): LabeledPiece {
  return {
    label: 'Top',
    value: 'Textured off-white knit polo shirt',
    matchedClosetItem: null,
    confidencePercent: 0,
    ...overrides,
  };
}

describe('buildAnatomyPieces — image resolution hierarchy (closet-first imagery)', () => {
  it('Scenario A/B: a matched piece shows the real wardrobe photo, not a fabricated one', () => {
    const matched = closetItem({});
    const [result] = buildAnatomyPieces([piece({ matchedClosetItem: matched })]);
    expect(result.imageUrl).toBe('https://example.com/sketch.png');
    expect(result.brand).toBe('Uniqlo');
    // The original AI recommendation text is preserved verbatim, never overwritten by the matched item's own name.
    expect(result.name).toBe('Textured off-white knit polo shirt');
  });

  it('Scenario B: isDirectReference is false for a fuzzy AI-suggestion match (caller did not pass isDirectWardrobeReference)', () => {
    const [result] = buildAnatomyPieces([piece({ matchedClosetItem: closetItem({}) })], undefined, false);
    expect(result.isOwned).toBe(true);
    expect(result.isDirectReference).toBe(false);
  });

  it('Scenario A: isDirectReference is true for a closet-only generation (caller passed isDirectWardrobeReference)', () => {
    const [result] = buildAnatomyPieces([piece({ matchedClosetItem: closetItem({}) })], undefined, true);
    expect(result.isOwned).toBe(true);
    expect(result.isDirectReference).toBe(true);
  });

  it('a piece with no matched item is never marked owned or direct, regardless of the caller flag', () => {
    const [result] = buildAnatomyPieces([piece({ matchedClosetItem: null })], undefined, true);
    expect(result.isOwned).toBe(false);
    expect(result.isDirectReference).toBe(false);
  });

  it('Scenario C: no match resolves to a deterministic illustration key, never an image URL', () => {
    const [result] = buildAnatomyPieces([piece({ value: 'White leather sneakers', matchedClosetItem: null })]);
    expect(result.imageUrl).toBeNull();
    expect(result.illustrationKey).toBe('sneakers');
  });

  it('Scenario D: an owned/matched item lacking its own imagery still reports true ownership — illustration is a fallback, not a demotion', () => {
    const matchedNoImage = closetItem({ sketchImageUrl: null, uploadedImageUrl: null, category: 'Trousers' });
    const [result] = buildAnatomyPieces([piece({ matchedClosetItem: matchedNoImage })], undefined, true);
    expect(result.imageUrl).toBeNull();
    expect(result.isOwned).toBe(true);
    expect(result.isDirectReference).toBe(true);
    expect(result.illustrationKey).toBe('trousers');
  });

  it('never fabricates ownership from name/visual similarity alone', () => {
    const [result] = buildAnatomyPieces([piece({ value: 'Ivory Knit Polo', matchedClosetItem: null })]);
    expect(result.isOwned).toBe(false);
  });
});

describe('isEntirelyOwned', () => {
  it('is true only when every non-anchor piece has a real match', () => {
    const owned = buildAnatomyPieces([piece({ matchedClosetItem: closetItem({}) })]);
    expect(isEntirelyOwned(owned)).toBe(true);

    const mixed = buildAnatomyPieces([
      piece({ matchedClosetItem: closetItem({}) }),
      piece({ value: 'Suggested shoes', matchedClosetItem: null }),
    ]);
    expect(isEntirelyOwned(mixed)).toBe(false);
  });

  it('ignores the anchor when deciding "entirely owned"', () => {
    const pieces = buildAnatomyPieces([
      piece({ label: 'Starting Piece', value: 'Vintage jacket', isAnchor: true, matchedClosetItem: null }),
      piece({ matchedClosetItem: closetItem({}) }),
    ]);
    expect(isEntirelyOwned(pieces)).toBe(true);
  });
});

describe('buildAnatomyPieces — matchTier flows through to the tile caption (Item 2 P0)', () => {
  it('carries an exact tier from the LabeledPiece to the AnatomyPiece', () => {
    const matched = closetItem({});
    const [result] = buildAnatomyPieces([
      piece({ matchedClosetItem: matched, confidencePercent: 92, matchTier: 'exact' }),
    ]);
    expect(result.matchTier).toBe('exact');
    expect(result.isOwned).toBe(true);
    expect(result.isDirectReference).toBe(false);
  });

  it('carries an alternative tier — the tile must not present it as an exact match', () => {
    const matched = closetItem({});
    const [result] = buildAnatomyPieces([
      piece({ matchedClosetItem: matched, confidencePercent: 88, matchTier: 'alternative' }),
    ]);
    expect(result.matchTier).toBe('alternative');
    expect(result.isOwned).toBe(true);
  });

  it('a direct wardrobe reference carries no tier (its caption is "In your closet", not a scored tier)', () => {
    const matched = closetItem({});
    const [result] = buildAnatomyPieces(
      [piece({ matchedClosetItem: matched, confidencePercent: 100, matchTier: null })],
      null,
      true,
    );
    expect(result.matchTier).toBeNull();
    expect(result.isDirectReference).toBe(true);
  });

  it('an unmatched piece carries no tier', () => {
    const [result] = buildAnatomyPieces([piece({ matchedClosetItem: null, matchTier: null })]);
    expect(result.matchTier).toBeNull();
    expect(result.isOwned).toBe(false);
  });
});

describe('buildAnatomyPieces — availability state flows through as its own dimension (Project Rotation Package 7A)', () => {
  it('carries matchedItemAvailabilityState through to availabilityState, independent of matchTier/isDirectReference', () => {
    const [result] = buildAnatomyPieces([
      piece({ matchedClosetItem: closetItem({}), matchTier: 'exact', matchedItemAvailabilityState: 'sent-out' }),
    ]);
    expect(result.availabilityState).toBe('sent-out');
    expect(result.matchTier).toBe('exact');
  });

  it('is null/absent when nothing was computed, never defaulting to a misleading state', () => {
    const [result] = buildAnatomyPieces([piece({ matchedClosetItem: closetItem({}) })]);
    expect(result.availabilityState ?? null).toBeNull();
  });
});

describe('describeAvailabilityCaption — restrained, state-specific copy (Project Rotation Package 7A)', () => {
  it('returns null for every state that should never surface a caption', () => {
    expect(describeAvailabilityCaption(null)).toBeNull();
    expect(describeAvailabilityCaption(undefined)).toBeNull();
    expect(describeAvailabilityCaption('available')).toBeNull();
    expect(describeAvailabilityCaption('unknown-historical-care')).toBeNull();
  });

  it('returns distinct, non-empty copy for every one of the 8 surfaced states', () => {
    const surfaced = [
      'available-future', 'optional-care-due', 'mandatory-care-outstanding', 'awaiting-professional-care',
      'sent-out', 'expected-return', 'delayed-return', 'manually-unavailable',
    ] as const;
    const captions = surfaced.map((state) => describeAvailabilityCaption(state));
    for (const caption of captions) expect(caption).toBeTruthy();
    expect(new Set(captions).size).toBe(surfaced.length);
  });
});
