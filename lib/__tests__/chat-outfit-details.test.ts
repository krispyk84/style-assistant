import { describe, expect, it } from 'vitest';

import type { OutfitChatContext } from '@/lib/outfit-chat-flow';
import { buildChatOutfitLabeledPieces } from '@/lib/chat-outfit-details';
import type { ClosetItem } from '@/types/closet';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// CP01b (Phase 06 follow-up): the chat-scoped details destination renders
// the canonical Anatomy presentation from the data the chat context
// actually carries (the SecondOpinionSubject's string piece lists). This
// file pins the builder that shapes those strings into the `LabeledPiece[]`
// `PiecesGrid` renders — anchor row only with a real anchor description,
// key pieces deduplicated against the anchor, shoes/accessories labelled,
// and every non-anchor piece resolved against the real closet with the
// same `resolveMatch` every other Anatomy surface uses (so ownership
// captions are earned by a real match attempt, never inferred). The anchor
// itself is never fuzzy-matched: the context carries only its description,
// never a closet id.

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
  } as ClosetItem;
}

function fakeContext(partial: Partial<OutfitChatContext>): OutfitChatContext {
  return {
    outfitTitle: 'Stone bomber, styled.',
    whyItWorks: 'The bomber carries the look.',
    ...partial,
  } as OutfitChatContext;
}

describe('buildChatOutfitLabeledPieces', () => {
  it('builds anchor + key pieces + shoes + accessories in order, with labels', () => {
    const pieces = buildChatOutfitLabeledPieces(
      fakeContext({
        anchorItem: 'Stone bomber jacket',
        keyPieces: ['White crewneck t-shirt', 'Black slim trousers'],
        shoes: ['White leather sneakers'],
        accessories: ['Brown leather belt', 'Silver watch'],
      }),
      [],
    );

    expect(pieces.map((p) => `${p.label}: ${p.value}`)).toEqual([
      'Starting Piece: Stone bomber jacket',
      'Top: White crewneck t-shirt',
      'Pants: Black slim trousers',
      'Shoes: White leather sneakers',
      'Accessory 1: Brown leather belt',
      'Accessory 2: Silver watch',
    ]);
    expect(pieces[0]?.isAnchor).toBe(true);
    expect(pieces.slice(1).every((p) => p.isAnchor !== true)).toBe(true);
    expect(pieces.every((p) => p.matchedClosetItem === null && p.confidencePercent === 0)).toBe(true);
  });

  it('emits no anchor row when the outfit is unanchored', () => {
    const pieces = buildChatOutfitLabeledPieces(
      fakeContext({ anchorItem: '', keyPieces: ['White crewneck t-shirt'] }),
      [],
    );
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.label).toBe('Top');
  });

  it('skips a key piece that duplicates the anchor', () => {
    const pieces = buildChatOutfitLabeledPieces(
      fakeContext({
        anchorItem: 'Stone bomber jacket',
        keyPieces: ['Stone bomber jacket', 'White crewneck t-shirt'],
      }),
      [],
    );
    expect(pieces.map((p) => p.value)).toEqual(['Stone bomber jacket', 'White crewneck t-shirt']);
  });

  it('resolves a piece against the real closet when it matches', () => {
    const closet = [
      fakeItem({ id: 'blazer-1', category: 'Blazer', title: 'Navy wool blazer' }),
    ];
    const pieces = buildChatOutfitLabeledPieces(
      fakeContext({ keyPieces: ['Navy wool blazer'] }),
      closet,
    );
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.matchedClosetItem?.id).toBe('blazer-1');
    expect(pieces[0]?.confidencePercent ?? 0).toBeGreaterThan(0);
  });

  it('leaves a piece unmatched when nothing in the closet matches it', () => {
    const closet = [
      fakeItem({ id: 'blazer-1', category: 'Blazer', title: 'Navy wool blazer' }),
    ];
    const pieces = buildChatOutfitLabeledPieces(
      fakeContext({ keyPieces: ['Red silk scarf'] }),
      closet,
    );
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.matchedClosetItem).toBeNull();
    expect(pieces[0]?.confidencePercent).toBe(0);
  });

  it('never fuzzy-matches the anchor, even when a same-title item exists', () => {
    const closet = [
      fakeItem({ id: 'bomber-1', category: 'Jacket', title: 'Stone bomber jacket' }),
    ];
    const pieces = buildChatOutfitLabeledPieces(
      fakeContext({ anchorItem: 'Stone bomber jacket', keyPieces: ['White crewneck t-shirt'] }),
      closet,
    );
    expect(pieces[0]?.isAnchor).toBe(true);
    expect(pieces[0]?.matchedClosetItem).toBeNull();
  });

  it('returns an empty list for a context with no pieces', () => {
    expect(buildChatOutfitLabeledPieces(fakeContext({}), [])).toEqual([]);
  });
});
