import { describe, expect, it } from 'vitest';

import { GARMENT_DESCRIPTION_INSTRUCTIONS } from '../closet-vision.prompts';

// D14 (same class as the shared sketch preamble): the garment-description
// instructions hard-coded an "expert menswear product analyst" role for
// every garment, regardless of the wearer's profile gender. The role is
// now gender-neutral; gender is expressed by the garment and the profile,
// never by this shared instruction text.
describe('GARMENT_DESCRIPTION_INSTRUCTIONS — D14 no hard-coded menswear', () => {
  it('contains no gendered role language', () => {
    const text = GARMENT_DESCRIPTION_INSTRUCTIONS;
    expect(text).toContain('expert fashion product analyst');
    expect(text).not.toContain('menswear');
    expect(text).not.toContain('womenswear');
  });
});
