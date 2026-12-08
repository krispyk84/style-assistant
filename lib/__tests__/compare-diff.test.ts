import { describe, it, expect } from 'vitest';

import { buildCompareDiff } from '@/lib/compare-diff';
import type { LabeledPiece } from '@/lib/outfit-piece-display';

function piece(label: string, value: string): LabeledPiece {
  return { label, value, matchedClosetItem: null, confidencePercent: 0 };
}

describe('buildCompareDiff', () => {
  it('identical looks put every role in stays and nothing in changes', () => {
    const pieces = [piece('Starting Piece', 'olive chore jacket'), piece('Top', 'Crisp white shirt')];
    const diff = buildCompareDiff(pieces, [...pieces]);
    expect(diff.changes).toEqual([]);
    expect(diff.stays).toEqual([
      { role: 'Starting Piece', valueA: 'olive chore jacket', valueB: 'olive chore jacket', status: 'same' },
      { role: 'Top', valueA: 'Crisp white shirt', valueB: 'Crisp white shirt', status: 'same' },
    ]);
  });

  it('a role with different values is a change, with both sides kept', () => {
    const diff = buildCompareDiff(
      [piece('Top', 'Crisp white shirt')],
      [piece('Top', 'Navy knit polo')],
    );
    expect(diff.stays).toEqual([]);
    expect(diff.changes).toEqual([
      { role: 'Top', valueA: 'Crisp white shirt', valueB: 'Navy knit polo', status: 'changed' },
    ]);
  });

  it('a role present in only one look is a change with a null side', () => {
    const diff = buildCompareDiff(
      [piece('Top', 'Crisp white shirt'), piece('Outerwear', 'Tan trench coat')],
      [piece('Top', 'Crisp white shirt')],
    );
    expect(diff.stays).toEqual([
      { role: 'Top', valueA: 'Crisp white shirt', valueB: 'Crisp white shirt', status: 'same' },
    ]);
    expect(diff.changes).toEqual([
      { role: 'Outerwear', valueA: 'Tan trench coat', valueB: null, status: 'changed' },
    ]);
  });

  it('matching ignores case and surrounding whitespace but keeps look A text for display', () => {
    const diff = buildCompareDiff(
      [piece('Top', '  Crisp White Shirt  ')],
      [piece('Top', 'crisp white shirt')],
    );
    expect(diff.changes).toEqual([]);
    expect(diff.stays).toHaveLength(1);
    expect(diff.stays[0]!.valueA).toBe('  Crisp White Shirt  ');
  });

  it('row order follows first appearance — look A order, then look B-only roles', () => {
    const diff = buildCompareDiff(
      [piece('Top', 'White shirt'), piece('Shoes', 'White sneakers')],
      [piece('Shoes', 'White sneakers'), piece('Accessory 1', 'Leather belt'), piece('Top', 'Blue shirt')],
    );
    expect(diff.changes.map((r) => r.role)).toEqual(['Top', 'Accessory 1']);
    expect(diff.stays.map((r) => r.role)).toEqual(['Shoes']);
  });

  it('two empty looks produce an empty diff', () => {
    expect(buildCompareDiff([], [])).toEqual({ changes: [], stays: [] });
  });
});
