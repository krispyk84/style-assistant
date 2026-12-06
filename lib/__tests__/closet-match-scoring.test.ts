import { describe, expect, it } from 'vitest';

import { extractGarmentGroup, scoreCategory } from '../closet-match-scoring';
import type { ClosetItem } from '@/types/closet';
import type { OutfitPiece } from '@/types/look-request';

function closetItem(overrides: Partial<ClosetItem>): ClosetItem {
  return {
    id: 'item-1',
    title: 'Striped Crewneck Sweater',
    brand: null,
    size: null,
    category: 'Knitwear',
    uploadedImageUrl: null,
    sketchImageUrl: null,
    sketchStatus: 'ready',
    savedAt: new Date().toISOString(),
    ...overrides,
  } as ClosetItem;
}

function piece(displayName: string, metadata: OutfitPiece['metadata'] = null): OutfitPiece {
  return { display_name: displayName, metadata };
}

// Real, on-device-reported issue: a "grey cashmere turtleneck" recommendation
// matched a striped crewneck sweater — both fall into the same broad
// "knitwear" garment group, but the neckline materially changes the
// garment. DESIGN.md/the matching engine never checked this dimension.
describe('scoreCategory — neckline guard', () => {
  it('hard-rejects a turtleneck recommendation matched against a crewneck item (text-inference path)', () => {
    const result = scoreCategory(
      piece('Grey cashmere turtleneck sweater'),
      closetItem({ title: 'Striped Crewneck Sweater', category: 'Knitwear' }),
    );
    expect(result.score).toBe(0);
    expect(result.reasons[0]).toContain('neckline_guard');
  });

  it('hard-rejects the same mismatch even when the piece carries structured "Knitwear" metadata', () => {
    const result = scoreCategory(
      piece('Grey cashmere turtleneck sweater', { category: 'Knitwear', color: 'Grey', formality: 'Smart Casual' }),
      closetItem({ title: 'Striped Crewneck Sweater', category: 'Knitwear' }),
    );
    expect(result.score).toBe(0);
    expect(result.reasons[0]).toContain('neckline_guard');
  });

  it('still allows a genuine turtleneck-to-turtleneck match', () => {
    const result = scoreCategory(
      piece('Grey cashmere turtleneck'),
      closetItem({ title: 'Charcoal Merino Turtleneck', category: 'Knitwear' }),
    );
    expect(result.score).toBeGreaterThan(0);
  });

  it('still allows an ordinary sweater recommendation (no stated neckline) to match a crewneck item', () => {
    const result = scoreCategory(
      piece('Grey wool sweater'),
      closetItem({ title: 'Striped Crewneck Sweater', category: 'Knitwear' }),
    );
    expect(result.score).toBeGreaterThan(0);
  });
});

describe('extractGarmentGroup — turtleneck without the word "sweater"', () => {
  it('resolves "turtleneck" alone to the knitwear group', () => {
    expect(extractGarmentGroup('Navy wool turtleneck')).toBe('knitwear');
  });
});
