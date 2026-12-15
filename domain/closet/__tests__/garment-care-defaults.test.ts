import { describe, expect, it } from 'vitest';
import {
  ACCESSORY_GARMENT_GROUPS,
  DEFAULT_CARE_PROFILE,
  getCareProfile,
  isAccessoryGarmentGroup,
  isPrimaryCareStepMandatory,
  resolveEffectiveCareMethod,
  resolveGarmentGroupForCategory,
  resolveResetsWearCounter,
} from '../garment-care-defaults';

describe('resolveGarmentGroupForCategory', () => {
  it('maps a stored ClosetItem category to its garment-group key via the shared closet-matching taxonomy', () => {
    expect(resolveGarmentGroupForCategory('Suit')).toBe('suit');
    expect(resolveGarmentGroupForCategory('Watch')).toBe('watch');
  });

  it('returns null for an unmapped or missing category, never a guess', () => {
    expect(resolveGarmentGroupForCategory('Something Unmapped')).toBeNull();
    expect(resolveGarmentGroupForCategory(null)).toBeNull();
    expect(resolveGarmentGroupForCategory(undefined)).toBeNull();
  });
});

describe('getCareProfile — never assumes a garment can be washed or steamed by default', () => {
  it('an unmapped category gets DEFAULT_CARE_PROFILE — no automatic care, no threshold', () => {
    const profile = getCareProfile(null);
    expect(profile).toBe(DEFAULT_CARE_PROFILE);
    expect(profile.defaultWearsBeforeClean).toBeNull();
    expect(profile.steps).toHaveLength(0);
  });

  it('accessories (watch, bag, belt, tie, scarf, hat, sunglasses) all resolve to no-automatic-care profiles', () => {
    for (const group of ACCESSORY_GARMENT_GROUPS) {
      const profile = getCareProfile(group);
      expect(profile.defaultWearsBeforeClean).toBeNull();
      expect(profile.steps).toHaveLength(0);
      expect(isAccessoryGarmentGroup(group)).toBe(true);
    }
  });

  it('a dress shirt is a two-step sequence: mandatory home-laundry, then OPTIONAL professional pressing', () => {
    const profile = getCareProfile('shirt');
    expect(profile.steps.map((s) => s.taskType)).toEqual(['home-laundry', 'professional-press']);
    expect(profile.steps[0]!.mandatory).toBe(true);
    expect(profile.steps[1]!.mandatory).toBe(false);
    expect(isPrimaryCareStepMandatory(profile)).toBe(true);
  });

  it('a suit is a single mandatory professional-dry-clean step', () => {
    const profile = getCareProfile('suit');
    expect(profile.steps).toHaveLength(1);
    expect(profile.steps[0]).toMatchObject({ taskType: 'professional-dry-clean', mandatory: true, resetsWearCounter: true });
  });
});

describe('resolveEffectiveCareMethod — individual garment overrides', () => {
  it('defaults to the category profile\'s primary step when no override is set', () => {
    expect(resolveEffectiveCareMethod(getCareProfile('suit'), null)).toBe('professional-dry-clean');
    expect(resolveEffectiveCareMethod(getCareProfile('shirt'), undefined)).toBe('home-laundry');
  });

  it('an individual override replaces the category default entirely', () => {
    expect(resolveEffectiveCareMethod(getCareProfile('suit'), 'home-laundry')).toBe('home-laundry');
  });

  it('an override of \'none\' suppresses care regardless of the category default', () => {
    expect(resolveEffectiveCareMethod(getCareProfile('suit'), 'none')).toBe('none');
  });

  it('a category with no steps at all (an accessory) resolves to \'none\' with no override', () => {
    expect(resolveEffectiveCareMethod(getCareProfile('watch'), null)).toBe('none');
  });
});

describe('resolveResetsWearCounter', () => {
  it('uses the profile\'s own per-step reset flag when the task type is one of its named steps', () => {
    const shirt = getCareProfile('shirt');
    expect(resolveResetsWearCounter(shirt, 'home-laundry')).toBe(true);
    expect(resolveResetsWearCounter(shirt, 'professional-press')).toBe(false); // the whole point of "steam/press care without resetting cleaning counters"
  });

  it('falls back to the method-based default for a task type outside the garment\'s usual sequence', () => {
    const suit = getCareProfile('suit'); // suit's own profile only names professional-dry-clean
    expect(resolveResetsWearCounter(suit, 'home-steam')).toBe(false);
    expect(resolveResetsWearCounter(suit, 'air-out')).toBe(false);
    expect(resolveResetsWearCounter(suit, 'home-laundry')).toBe(true);
    expect(resolveResetsWearCounter(suit, 'professional-dry-clean')).toBe(true);
  });
});
