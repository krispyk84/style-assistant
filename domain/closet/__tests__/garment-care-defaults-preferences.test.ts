import { describe, expect, it } from 'vitest';
import { getEffectiveCareProfile, getCareProfile, isCareStepMandatory } from '../garment-care-defaults';

// Project Rotation Package 5, Decision 2 — the dress-shirt mandatory-
// pressing preference and its override hierarchy. This module stays
// settings-free (preferences are passed in explicitly, never read from
// AsyncStorage here) — see getEffectiveCareProfile's own comment.

describe('getEffectiveCareProfile — dress-shirt mandatory pressing preference', () => {
  it('unset behaves exactly as the generic default: pressing stays optional for shirts', () => {
    const effective = getEffectiveCareProfile('shirt');
    const generic = getCareProfile('shirt');
    expect(effective).toEqual(generic);
    expect(isCareStepMandatory(effective, 'professional-press')).toBe(false);
  });

  it('set, makes professional pressing mandatory for shirts via the normal needsCare/profile-resolution path', () => {
    const effective = getEffectiveCareProfile('shirt', { dressShirtMandatoryPressing: true });
    expect(isCareStepMandatory(effective, 'professional-press')).toBe(true);
    // The home-laundry step is untouched — only pressing's mandatory flag flips.
    expect(isCareStepMandatory(effective, 'home-laundry')).toBe(true); // already mandatory in the generic profile
    expect(effective.defaultWearsBeforeClean).toBe(getCareProfile('shirt').defaultWearsBeforeClean); // threshold is unaffected
  });

  it('never applies to any other garment group, even when the preference is set', () => {
    const effective = getEffectiveCareProfile('suit', { dressShirtMandatoryPressing: true });
    expect(effective).toEqual(getCareProfile('suit'));
  });

  it('a null garment group (unmapped category) is unaffected', () => {
    const effective = getEffectiveCareProfile(null, { dressShirtMandatoryPressing: true });
    expect(effective).toEqual(getCareProfile(null));
  });
});
