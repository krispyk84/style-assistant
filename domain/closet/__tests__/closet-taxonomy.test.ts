import { describe, expect, it } from 'vitest';

import { requiredSlotsForTier } from '../closet-taxonomy';

// F7: accessories were code-forced, not just over-suggested by the model —
// TIER_SLOT_RULES hardcoded watch/sunglasses as `required: true` for every
// tier unconditionally, so a generation request HAD to fill a watch id and
// a sunglasses id even for, say, an indoor office look. Fixed to
// `required: false` for all three tiers — still offered as candidates in
// the shortlist, never force-filled.
describe('requiredSlotsForTier — watch/sunglasses are offered, not forced (F7)', () => {
  it.each(['casual', 'smart-casual', 'business'] as const)('%s tier never requires watch or sunglasses', (tier) => {
    const required = requiredSlotsForTier(tier);
    expect(required).not.toContain('watch');
    expect(required).not.toContain('sunglasses');
  });

  it('still requires the structural basics (footwear, bottoms, primaryTop) for every tier', () => {
    for (const tier of ['casual', 'smart-casual', 'business'] as const) {
      const required = requiredSlotsForTier(tier);
      expect(required).toContain('footwear');
      expect(required).toContain('bottoms');
      expect(required).toContain('primaryTop');
    }
  });

  it('business still requires a secondary top (blazer/sport jacket)', () => {
    expect(requiredSlotsForTier('business')).toContain('secondaryTop');
  });
});
