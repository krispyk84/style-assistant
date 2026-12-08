import { describe, expect, it } from 'vitest';

import { buildSubjectRenderingBrief } from '../body-type-severity';

// Regression coverage for a real, shipped bug: the generic HEAD / FACE line
// ("this is not a specific person's likeness") was being emitted in the same
// prompt that separately instructs the model to match a real identity-
// reference photo -- a direct contradiction that worked against identity
// preservation even when the photo was correctly wired into the request.
describe('buildSubjectRenderingBrief — identity-reference suppression', () => {
  const baseInput = {
    gender: 'man',
    heightCm: 180,
    weightKg: 80,
    bodyType: 'rectangle',
    skinTone: 'medium',
    hairColor: 'brown',
  };

  it('emits SKIN TONE and HEAD / FACE lines when no identity reference is attached', () => {
    const { block } = buildSubjectRenderingBrief(baseInput);
    expect(block).toContain('SKIN TONE:');
    expect(block).toContain('HEAD / FACE:');
    expect(block).toContain("this is not a specific person's likeness");
  });

  it('suppresses SKIN TONE and HEAD / FACE lines when hasIdentityReference is true', () => {
    const { block } = buildSubjectRenderingBrief({ ...baseInput, hasIdentityReference: true });
    expect(block).not.toContain('SKIN TONE:');
    expect(block).not.toContain('HEAD / FACE:');
    expect(block).not.toContain("this is not a specific person's likeness");
  });

  it('still includes physique, height, and proportion guidance when hasIdentityReference is true', () => {
    const { block } = buildSubjectRenderingBrief({ ...baseInput, hasIdentityReference: true });
    expect(block).toContain('PHYSIQUE:');
    expect(block).toContain('HEAD-TO-BODY PROPORTION:');
  });

  it('drops the skin-tone negative prompt when hasIdentityReference is true', () => {
    const withoutRef = buildSubjectRenderingBrief({ ...baseInput, skinTone: 'fair' });
    const withRef = buildSubjectRenderingBrief({ ...baseInput, skinTone: 'fair', hasIdentityReference: true });
    expect(withoutRef.negativePrompt).toContain('tan skin, olive skin');
    expect(withRef.negativePrompt).not.toContain('tan skin, olive skin');
  });

  it('suppresses the HEAD / FACE line even when only hairColor (no skinTone) is set', () => {
    const { block } = buildSubjectRenderingBrief({
      gender: 'man',
      bodyType: 'rectangle',
      hairColor: 'blonde',
      hasIdentityReference: true,
    });
    expect(block).not.toContain('HEAD / FACE:');
  });
});

// D13: the skin-tone "Do not render …" lines in buildNegativeInstruction
// contradicted the attached identity photo — the same prompt told the model
// to match the real person's complexion AND not to render that complexion.
// They are now suppressed whenever a real identity reference is attached,
// while the physique negatives (which still come from text) stay.
describe('buildSubjectRenderingBrief — D13 skin-tone negatives vs identity reference', () => {
  const baseInput = {
    gender: 'man',
    heightCm: 180,
    weightKg: 80,
    bodyType: 'rectangle',
    skinTone: 'medium',
    hairColor: 'brown',
  };

  it.each(['fair', 'light', 'medium', 'olive', 'deep', 'black'] as const)(
    'emits no skin-tone "Do not render" line for skinTone %s when hasIdentityReference is true',
    (skinTone) => {
      const { block } = buildSubjectRenderingBrief({ ...baseInput, skinTone, hasIdentityReference: true });
      expect(block).not.toMatch(/Do not render .*skin/i);
    },
  );

  it('still emits the skin-tone "Do not render" line when no identity reference is attached', () => {
    const { block } = buildSubjectRenderingBrief({ ...baseInput, skinTone: 'medium' });
    expect(block).toContain('Do not render very pale or very dark skin — skin tone must be medium/tanned.');
  });

  it('keeps the physique negatives when hasIdentityReference is true (build still comes from text)', () => {
    const { block } = buildSubjectRenderingBrief({ ...baseInput, bodyType: 'slim', hasIdentityReference: true });
    expect(block).toContain('Do not render a heavy, muscular, or bulky build');
    expect(block).toContain('do not default to a generic slim fashion mannequin figure');
  });
});
