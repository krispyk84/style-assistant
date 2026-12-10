import { describe, it, expect } from 'vitest';

import { isAnchorOutsideWardrobe } from '@/lib/wardrobes/anchor-wardrobe-conflict';

describe('isAnchorOutsideWardrobe', () => {
  it('is never a conflict for "All my closet" (memberIds null)', () => {
    expect(isAnchorOutsideWardrobe(['a'], null)).toBe(false);
    expect(isAnchorOutsideWardrobe([], null)).toBe(false);
  });

  it('is false when every anchor id is a member', () => {
    expect(isAnchorOutsideWardrobe(['a', 'b'], new Set(['a', 'b', 'c']))).toBe(false);
  });

  it('is false when there are no anchor ids at all', () => {
    expect(isAnchorOutsideWardrobe([], new Set(['a']))).toBe(false);
  });

  it('is true when any anchor id is not a member', () => {
    expect(isAnchorOutsideWardrobe(['a', 'x'], new Set(['a', 'b']))).toBe(true);
  });

  it('is true when the wardrobe is empty but an anchor id is given', () => {
    expect(isAnchorOutsideWardrobe(['a'], new Set())).toBe(true);
  });
});
