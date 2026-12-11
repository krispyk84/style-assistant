import { describe, expect, it } from 'vitest';

import { buildClosetItemSketchPrompt, type ClosetItemSketchInput } from '../closet-item-sketch.prompts';

function footwearInput(overrides: Partial<ClosetItemSketchInput> = {}): ClosetItemSketchInput {
  return {
    category: 'footwear',
    type: 'espadrille',
    color: 'off-white',
    vampConstruction: 'woven/crossed straps lattice across the vamp',
    mustPreserve: ['woven crossed-strap vamp pattern'],
    ...overrides,
  };
}

// F7: a real, reported bug — a shoe's distinctive woven/crossed-strap vamp
// pattern was described imprecisely in text and lost in the rendered
// sketch. Footwear now attaches the item's own photo as a reference image
// (closet-sketch-service.ts); this pins that the prompt actually tells the
// model what that attached image governs.
describe('buildClosetItemSketchPrompt — reference image instruction (F7)', () => {
  it('includes a REFERENCE IMAGE instruction when hasReferenceImage is true', () => {
    const prompt = buildClosetItemSketchPrompt(footwearInput({ hasReferenceImage: true }));
    expect(prompt).toContain('REFERENCE IMAGE — GROUND TRUTH');
    expect(prompt).toContain('the ACTUAL product this sketch is made from');
  });

  it('omits the reference image instruction when hasReferenceImage is false or absent', () => {
    const promptFalse = buildClosetItemSketchPrompt(footwearInput({ hasReferenceImage: false }));
    const promptAbsent = buildClosetItemSketchPrompt(footwearInput());
    expect(promptFalse).not.toContain('REFERENCE IMAGE');
    expect(promptAbsent).not.toContain('REFERENCE IMAGE');
  });
});
