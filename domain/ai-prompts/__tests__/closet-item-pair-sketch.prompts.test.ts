import { describe, expect, it } from 'vitest';

import { buildClosetItemPairSketchPrompt, type ClosetItemPairPiece } from '../closet-item-pair-sketch.prompts';

function suitPieces(): ClosetItemPairPiece[] {
  return [
    { title: 'Taupe suit jacket', category: 'Blazer', primaryColor: 'taupe', material: 'linen blend' },
    { title: 'Taupe suit trousers', category: 'Trousers', primaryColor: 'taupe', material: 'linen blend' },
  ];
}

// A real, reported bug: the composition rule used to offer "side by side,
// or the lower piece laid flat below the upper piece" as two equally valid
// layouts for a combined two-piece set (e.g. a suit jacket + trousers) —
// picking the stacked layout wasn't a rule violation at all, so different
// suit pairs rendered inconsistently (one side by side, another with the
// jacket stacked above the trousers). Narrowed to side-by-side only.
describe('buildClosetItemPairSketchPrompt — side-by-side-only composition (F7 follow-up)', () => {
  it('mandates side-by-side layout and forbids any vertical stacking', () => {
    const prompt = buildClosetItemPairSketchPrompt({
      setTitle: 'Taupe suit',
      items: suitPieces(),
      matchColor: 'taupe',
    });
    expect(prompt).toContain('SIDE BY SIDE');
    expect(prompt).toContain('NEVER one above/below the other');
    expect(prompt).toContain('no vertical stacking of one piece over the other');
  });

  it('no longer offers "the lower piece laid flat below the upper piece" as a valid alternative layout', () => {
    const prompt = buildClosetItemPairSketchPrompt({
      setTitle: 'Taupe suit',
      items: suitPieces(),
      matchColor: 'taupe',
    });
    expect(prompt).not.toContain('laid flat below the upper piece');
  });

  it('repeats the side-by-side instruction as a final reminder, for recency reinforcement', () => {
    const prompt = buildClosetItemPairSketchPrompt({
      setTitle: 'Taupe suit',
      items: suitPieces(),
      matchColor: 'taupe',
    });
    expect(prompt).toContain('FINAL REMINDER: arrange the two pieces SIDE BY SIDE');
  });
});
