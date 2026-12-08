import { describe, expect, it } from 'vitest';

import { chunkLooksIntoRows, LOOKS_GALLERY_COLUMNS } from '@/lib/looks-gallery';

describe('chunkLooksIntoRows', () => {
  it('uses two columns', () => {
    expect(LOOKS_GALLERY_COLUMNS).toBe(2);
  });

  it('returns no rows for an empty list', () => {
    expect(chunkLooksIntoRows([])).toEqual([]);
  });

  it('chunks an even list into full pairs, in order', () => {
    expect(chunkLooksIntoRows(['a', 'b', 'c', 'd'])).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });

  it('leaves an odd final row short — the renderer pads it with an invisible spacer', () => {
    expect(chunkLooksIntoRows(['a', 'b', 'c'])).toEqual([['a', 'b'], ['c']]);
  });

  it('handles a single item', () => {
    expect(chunkLooksIntoRows(['a'])).toEqual([['a']]);
  });

  it('does not mutate the input array', () => {
    const input = ['a', 'b', 'c'];
    chunkLooksIntoRows(input);
    expect(input).toEqual(['a', 'b', 'c']);
  });
});
