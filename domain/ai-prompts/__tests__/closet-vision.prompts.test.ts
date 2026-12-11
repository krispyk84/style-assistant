import { describe, expect, it } from 'vitest';

import { GARMENT_DESCRIPTION_INSTRUCTIONS, FOOTWEAR_DESCRIPTION_INSTRUCTIONS, FOOTWEAR_DESCRIPTION_JSON_SCHEMA, FOOTWEAR_DESCRIPTION_USER_TEXT } from '../closet-vision.prompts';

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

// A real, reported bug: a Zegna espadrille's distinctive woven/crossed-strap
// vamp pattern was rendered as a plain stitched vamp — the vision-extraction
// schema's vampConstruction field only named three archetypes (elastic gore,
// eyelet lacing, U-moc apron seam), none of which cue a woven strap pattern,
// so the model plausibly rounded an unlisted pattern off to the closest-
// sounding named example instead of describing what it actually saw.
describe('FOOTWEAR_DESCRIPTION — vamp construction cues a woven/crossed-strap pattern, not just the three original archetypes', () => {
  it('the vampConstruction schema field names a woven/crossed-strap example and says the list is not exhaustive', () => {
    const description = FOOTWEAR_DESCRIPTION_JSON_SCHEMA.schema.properties.vampConstruction.description;
    expect(description).toMatch(/woven|crossed|lattice/i);
    expect(description).toMatch(/not an exhaustive list|describe exactly what is visible/i);
  });

  it('the instructions tell the model to describe an unlisted pattern in its own words rather than rounding it to the nearest named example', () => {
    expect(FOOTWEAR_DESCRIPTION_INSTRUCTIONS).toMatch(/woven|crossed|lattice/i);
    expect(FOOTWEAR_DESCRIPTION_INSTRUCTIONS).toContain('not a checklist to pick the closest match from');
  });

  it('the user-facing analysis text calls out the woven/strap pattern as easy to miss', () => {
    expect(FOOTWEAR_DESCRIPTION_USER_TEXT).toMatch(/woven|crossed|lattice/i);
  });
});
