import { describe, expect, it } from 'vitest';

import { compactClosetCaption } from '@/lib/closet-caption';

// Project Swiss Package 05 — #26: the 4-column caption is a deterministic,
// display-only compaction of the stored title.
describe('compactClosetCaption', () => {
  it('drops trailing qualifier clauses', () => {
    expect(compactClosetCaption('Navy wool double-breasted blazer with patch pockets')).toBe('Navy wool double-breasted blazer');
    expect(compactClosetCaption('Light blue Oxford cotton button-down shirt, slim fit')).toBe('Blue oxford cotton button-down shirt');
    expect(compactClosetCaption('Dark brown suede chukka boots by Clarks')).toBe('Brown suede chukka boots');
  });

  it('applies the shared shortener rules first (filler words, sentence case)', () => {
    expect(compactClosetCaption('Textured off-white knit polo shirt')).toBe('Off-white knit polo');
  });

  it('leaves a short title alone', () => {
    expect(compactClosetCaption('Grey flannel trousers')).toBe('Grey flannel trousers');
  });

  it('never returns an empty caption', () => {
    expect(compactClosetCaption('With love')).not.toBe('');
    expect(compactClosetCaption('In')).toBe('In');
  });

  it('does not split inside a word containing "in" or "by"', () => {
    expect(compactClosetCaption('Linen shirt')).toBe('Linen shirt');
    expect(compactClosetCaption('Ruby knit tie')).toBe('Ruby knit tie');
  });
});
