import { describe, expect, it } from 'vitest';

import { reconcileOutfitCompatibility, type CompatibilityPiece } from '../outfit-compatibility';

// A real, reported bug: a "Build from closet" outfit layered a short-sleeve
// knit polo sweater over a long-sleeve turtleneck — a combination nobody
// would actually wear. The prose rule that already forbade this
// (closet-outfits.prompts.ts's "TOP LAYERING COORDINATION") was ignored by
// the model, proving prompt-text-only enforcement is unreliable for a hard
// constraint. These fixtures pin the deterministic backstop.

function piece(overrides: Partial<CompatibilityPiece> & Pick<CompatibilityPiece, 'id' | 'text'>): CompatibilityPiece {
  return { category: undefined, removable: true, ...overrides };
}

describe('reconcileOutfitCompatibility — invalid combinations are caught and a removable piece is dropped', () => {
  it('drops the removable half of a short-sleeve polo stacked with a long-sleeve turtleneck', () => {
    const polo = piece({ id: 'polo-1', text: 'Olive knit polo sweater', category: 'polo' });
    const turtleneck = piece({ id: 'tn-1', text: 'Navy merino turtleneck', category: 'knitwear' });
    const result = reconcileOutfitCompatibility([polo, turtleneck]);
    expect(result.unresolved).toBe(false);
    expect(result.droppedIds).toHaveLength(1);
    expect(['polo-1', 'tn-1']).toContain(result.droppedIds[0]);
  });

  it('rejects (unresolved) when neither conflicting piece is removable — e.g. an explicit starting piece on both sides', () => {
    const polo = piece({ id: 'polo-1', text: 'Olive knit polo sweater', category: 'polo', removable: false });
    const turtleneck = piece({ id: 'tn-1', text: 'Navy merino turtleneck', category: 'knitwear', removable: false });
    const result = reconcileOutfitCompatibility([polo, turtleneck]);
    expect(result.unresolved).toBe(true);
  });

  it('never drops a non-removable starting piece when the other side is removable', () => {
    const anchor = piece({ id: 'polo-1', text: 'Olive knit polo sweater', category: 'polo', removable: false });
    const turtleneck = piece({ id: 'tn-1', text: 'Navy merino turtleneck', category: 'knitwear' });
    const result = reconcileOutfitCompatibility([anchor, turtleneck]);
    expect(result.unresolved).toBe(false);
    expect(result.droppedIds).toEqual(['tn-1']);
  });

  it('flags two turtlenecks stacked (turtleneck underneath another turtleneck)', () => {
    const a = piece({ id: 'tn-a', text: 'Charcoal turtleneck', category: 'knitwear' });
    const b = piece({ id: 'tn-b', text: 'Cream roll-neck sweater', category: 'knitwear' });
    const result = reconcileOutfitCompatibility([a, b]);
    expect(result.unresolved).toBe(false);
    expect(result.droppedIds).toHaveLength(1);
  });

  it('flags two knitwear sweaters stacked as secondary top + thermal layer, even with no neckline conflict', () => {
    const a = piece({ id: 'sw-a', text: 'Navy crewneck sweater', category: 'knitwear' });
    const b = piece({ id: 'sw-b', text: 'Grey crewneck sweater', category: 'knitwear' });
    const result = reconcileOutfitCompatibility([a, b]);
    expect(result.unresolved).toBe(false);
    expect(result.droppedIds).toHaveLength(1);
  });

  it('amends styling commentary with the dropped piece\'s own title', () => {
    const a = piece({ id: 'tn-a', text: 'Charcoal turtleneck', category: 'knitwear' });
    const b = piece({ id: 'tn-b', text: 'Cream turtleneck', category: 'knitwear' });
    const result = reconcileOutfitCompatibility([a, b]);
    expect(result.droppedTitles).toEqual([result.droppedIds[0] === 'tn-a' ? 'Charcoal turtleneck' : 'Cream turtleneck']);
  });
});

describe('reconcileOutfitCompatibility — legitimate combinations are left untouched', () => {
  const cases: [string, CompatibilityPiece[]][] = [
    ['dress shirt + crewneck sweater', [
      piece({ id: 'shirt', text: 'White dress shirt', category: 'shirt' }),
      piece({ id: 'sweater', text: 'Navy crewneck sweater', category: 'knitwear' }),
    ]],
    ['dress shirt + cardigan', [
      piece({ id: 'shirt', text: 'White dress shirt', category: 'shirt' }),
      piece({ id: 'cardigan', text: 'Camel cardigan', category: 'cardigan' }),
    ]],
    ['knit polo + sport coat (a structured layer is always legitimate over anything underneath)', [
      piece({ id: 'polo', text: 'Navy knit polo', category: 'polo' }),
      piece({ id: 'coat', text: 'Grey herringbone sport coat', category: 'blazer' }),
    ]],
    ['turtleneck + sport coat', [
      piece({ id: 'tn', text: 'Black turtleneck', category: 'knitwear' }),
      piece({ id: 'coat', text: 'Navy sport coat', category: 'blazer' }),
    ]],
    ['turtleneck + sport coat + overcoat', [
      piece({ id: 'tn', text: 'Black turtleneck', category: 'knitwear' }),
      piece({ id: 'coat', text: 'Navy sport coat', category: 'blazer' }),
      piece({ id: 'overcoat', text: 'Camel overcoat', category: 'coat' }),
    ]],
  ];

  it.each(cases)('%s — no conflict, nothing dropped', (_label, pieces) => {
    const result = reconcileOutfitCompatibility(pieces);
    expect(result.unresolved).toBe(false);
    expect(result.droppedIds).toEqual([]);
  });
});

describe('reconcileOutfitCompatibility — text-only fallback (no category available)', () => {
  it('still catches a neck conflict from title text alone, for the free-text AI-anchor pipeline', () => {
    const polo = piece({ id: 'p1', text: 'Short-sleeve knit polo' });
    const turtleneck = piece({ id: 'p2', text: 'Long-sleeve merino turtleneck' });
    const result = reconcileOutfitCompatibility([polo, turtleneck]);
    expect(result.unresolved).toBe(false);
    expect(result.droppedIds).toHaveLength(1);
  });

  it('does not flag a turtleneck worn with a blazer described only by text', () => {
    const turtleneck = piece({ id: 'p1', text: 'Black turtleneck' });
    const blazer = piece({ id: 'p2', text: 'Navy blazer' });
    const result = reconcileOutfitCompatibility([turtleneck, blazer]);
    expect(result.unresolved).toBe(false);
    expect(result.droppedIds).toEqual([]);
  });
});
