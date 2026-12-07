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
