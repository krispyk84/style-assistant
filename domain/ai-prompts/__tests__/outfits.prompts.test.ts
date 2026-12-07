import { describe, expect, it } from 'vitest';

import { buildGenerateOutfitsInstructions, buildRegenerateTierInstructions } from '../outfits.prompts';

// A real, on-device-reported issue: an outfit the stylist labelled "Smart
// Casual" was styled with a necktie, dress shirt, and dress shoes — reading
// as business attire. Root cause: the business tier had explicit shirt/
// footwear guidance; smart-casual had none in this generation path at all.
describe('buildGenerateOutfitsInstructions — smart-casual formality calibration', () => {
  it('explicitly discourages a necktie-and-dress-shirt combination for smart-casual', () => {
    const instructions = buildGenerateOutfitsInstructions(['smart-casual']);
    expect(instructions).toMatch(/smart-casual tier styling/i);
    expect(instructions).toContain('never a full dress-shirt-and-necktie combination');
  });

  it('instructs the model to judge formality holistically rather than by a single piece', () => {
    const instructions = buildGenerateOutfitsInstructions(['smart-casual']);
    expect(instructions).toMatch(/a sport jacket alone does not make an outfit businesswear/);
  });

  it('instructs the model never to alter the anchor to resolve a formality conflict', () => {
    const instructions = buildGenerateOutfitsInstructions(['smart-casual']);
    expect(instructions).toMatch(/anchor vs\. requested tier conflicts/i);
    expect(instructions).toContain('The anchor is fixed.');
  });

  it('includes the same calibration rules in the regenerate-tier path', () => {
    const instructions = buildRegenerateTierInstructions();
    expect(instructions).toMatch(/smart-casual tier styling/i);
    expect(instructions).toMatch(/anchor vs\. requested tier conflicts/i);
  });
});
