import { describe, expect, it } from 'vitest';
import { isGenerationEligible, scopeGenerationItemsToAvailability, type GenerationAvailabilityItem } from '../generation-availability-scope';

const TODAY = '2026-12-15';

function item(overrides: Partial<GenerationAvailabilityItem> = {}): GenerationAvailabilityItem {
  return { id: 'a', category: 'Shirt', ...overrides };
}

describe('isGenerationEligible — composes the FULL ten-state resolver, not the minimal two-state one', () => {
  it('a plain available item is eligible', () => {
    expect(isGenerationEligible(item(), TODAY)).toBe(true);
  });

  it('a garment sent out (no mandatory-care involvement) is NOT eligible for "right now"', () => {
    expect(isGenerationEligible(item({ availabilityStatus: 'at-cleaner', expectedAvailableAt: '2026-12-20' }), TODAY)).toBe(false);
  });

  it('a manual unavailability override is NOT eligible regardless of everything else', () => {
    expect(isGenerationEligible(item({ manualAvailabilityOverride: 'unavailable' }), TODAY)).toBe(false);
  });

  it('a garment over its MANDATORY wear threshold is NOT eligible — even though availabilityStatus itself was never written (the exact gap the minimal resolveAvailability/scopeClosetItemsToAvailability pair cannot see)', () => {
    // Shirt's primary step (home-laundry) is mandatory, defaultWearsBeforeClean: 1.
    expect(isGenerationEligible(item({ wearsSinceClean: 2, lastWornAt: new Date() }), TODAY)).toBe(false);
  });

  it('a garment over its OPTIONAL wear threshold is still eligible (optional care due, still wearable)', () => {
    // Watch has NONE_PROFILE (no automatic care at all) — never crosses a threshold.
    expect(isGenerationEligible(item({ category: 'Watch', wearsSinceClean: 50, lastWornAt: new Date() }), TODAY)).toBe(true);
  });

  it('a garment with no care/wear history at all (unknown-historical-care) is eligible — migrated garments are never retroactively blocked', () => {
    expect(isGenerationEligible(item({ category: 'Unmapped Category' }), TODAY)).toBe(true);
  });

  it('a garment sent out but expected back ON the intended future wear date IS eligible for that date — "available-future", never "right now"', () => {
    const futureItem = item({ availabilityStatus: 'at-cleaner', expectedAvailableAt: '2026-12-20' });
    expect(isGenerationEligible(futureItem, TODAY, '2026-12-22')).toBe(true); // future trip/Week day — eligible
    expect(isGenerationEligible(futureItem, TODAY, TODAY)).toBe(false); // same as "right now" — not eligible
    expect(isGenerationEligible(futureItem, TODAY)).toBe(false); // omitted forWearDateKey defaults to "right now"
  });

  it('a garment sent out with NO expected return date is never eligible, even for a far-future wear date', () => {
    expect(isGenerationEligible(item({ availabilityStatus: 'at-cleaner' }), TODAY, '2027-06-01')).toBe(false);
  });

  it('the Decision 2 dress-shirt-mandatory-pressing preference does not, by itself, change pool eligibility (it only tightens which STEP is mandatory, not the wear-threshold gate already covered above)', () => {
    const shirt = item({ wearsSinceClean: 0, lastWornAt: new Date() });
    expect(isGenerationEligible(shirt, TODAY, TODAY, { dressShirtMandatoryPressing: true })).toBe(true);
    expect(isGenerationEligible(shirt, TODAY, TODAY, { dressShirtMandatoryPressing: false })).toBe(true);
  });

  it('an individual wearsBeforeCleanOverride is honored over the category default', () => {
    // Shirt default threshold is 1 — override raises it to 5, so 2 wears is still fine.
    expect(isGenerationEligible(item({ wearsSinceClean: 2, lastWornAt: new Date(), wearsBeforeCleanOverride: 5 }), TODAY)).toBe(true);
  });
});

describe('scopeGenerationItemsToAvailability', () => {
  it('filters a pool to only generation-eligible items, preserving order', () => {
    const pool: GenerationAvailabilityItem[] = [
      item({ id: 'available' }),
      item({ id: 'sent-out', availabilityStatus: 'at-cleaner' }),
      item({ id: 'manual-override', manualAvailabilityOverride: 'unavailable' }),
      item({ id: 'mandatory-care-due', wearsSinceClean: 3, lastWornAt: new Date() }),
      item({ id: 'unknown-history', category: 'Unmapped' }),
    ];
    expect(scopeGenerationItemsToAvailability(pool, TODAY).map((i) => i.id)).toEqual(['available', 'unknown-history']);
  });

  it('a future wear date reintroduces a currently-sent-out item expected back in time', () => {
    const pool: GenerationAvailabilityItem[] = [
      item({ id: 'back-in-time', availabilityStatus: 'at-cleaner', expectedAvailableAt: '2026-12-18' }),
      item({ id: 'still-out', availabilityStatus: 'at-cleaner', expectedAvailableAt: '2026-12-25' }),
    ];
    expect(scopeGenerationItemsToAvailability(pool, TODAY, '2026-12-20').map((i) => i.id)).toEqual(['back-in-time']);
  });
});
