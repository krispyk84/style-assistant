import { describe, expect, it } from 'vitest';

import { AVAILABILITY_CAPTIONS, formatShortDate } from '../availability-captions';

// Project Swiss ER07 (Round 3): extracted out of
// components/closet/wardrobe/WearAndCareSection.tsx so the Care
// Dashboard's new "Away for professional care" section shows the exact
// same wording for the exact same states — pinning that here, not just
// in WearAndCareSection's own existing coverage, so a future edit to one
// caller can't silently drift from the other.

describe('AVAILABILITY_CAPTIONS', () => {
  it('covers every away-for-care state the Care Dashboard filters for', () => {
    expect(AVAILABILITY_CAPTIONS['awaiting-professional-care']!()).toBe('Awaiting pickup for professional care');
    expect(AVAILABILITY_CAPTIONS['sent-out']!()).toBe('Sent out for care');
    expect(AVAILABILITY_CAPTIONS['expected-return']!('2026-03-10')).toBe(`At the cleaner — back ${formatShortDate('2026-03-10')}`);
    expect(AVAILABILITY_CAPTIONS['expected-return']!()).toBe('At the cleaner — back soon');
    expect(AVAILABILITY_CAPTIONS['delayed-return']!('2026-03-10')).toBe(`Return overdue — expected ${formatShortDate('2026-03-10')}`);
    expect(AVAILABILITY_CAPTIONS['delayed-return']!()).toBe('Return overdue');
  });

  it('never implies a garment is confirmed clean or back — only states what it actually knows', () => {
    for (const key of Object.keys(AVAILABILITY_CAPTIONS)) {
      const caption = AVAILABILITY_CAPTIONS[key]!().toLowerCase();
      expect(caption).not.toMatch(/\b(is clean|cleaned|confirmed)\b/);
    }
  });
});
