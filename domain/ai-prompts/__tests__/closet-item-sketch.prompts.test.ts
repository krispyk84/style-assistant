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

  // A real, reported bug: with no scope stated, the model copied the
  // reference photo's own camera angle (a flat side-on or head-on shoe
  // product shot) instead of following the app's own 3-quarter-view
  // composition rule for shoes -- every sketch came out in whatever angle
  // the uploaded photo happened to be shot from.
  it('tells the model the reference image governs construction/material/color only, never camera angle or item count', () => {
    const prompt = buildClosetItemSketchPrompt(footwearInput({ hasReferenceImage: true }));
    expect(prompt).toContain('does NOT govern camera angle, pose, framing, crop, or item count');
    expect(prompt).toContain('do not copy that camera angle, composition, or item count');
  });

  it('reinforces the shoes composition rule to hold the 3-quarter angle regardless of the reference photo\'s own angle', () => {
    const prompt = buildClosetItemSketchPrompt(footwearInput({ hasReferenceImage: true }));
    expect(prompt).toContain('Use this 3-quarter angle even when the reference photo was shot flat');
  });

  // A real, reported follow-up: even after the angle fix above, a pair-of-
  // shoes reference photo still produced a pair-of-shoes sketch, because
  // the composition rule itself used to offer "single OR pair" as two
  // equally valid options for shoes -- picking "pair" to match the
  // reference wasn't a violation of that older rule at all.
  it('mandates a single shoe, never a pair, regardless of what the reference photo shows', () => {
    const prompt = buildClosetItemSketchPrompt(footwearInput({ hasReferenceImage: true }));
    expect(prompt).toContain('ALWAYS render as a single hero shoe/boot in elegant 3-quarter view -- never a pair');
    expect(prompt).toContain('choose ONE of them and render only that one shoe');
  });

  it('repeats the single-shoe/3-quarter-view instruction as a final reminder when a reference image is attached', () => {
    const withRef = buildClosetItemSketchPrompt(footwearInput({ hasReferenceImage: true }));
    const withoutRef = buildClosetItemSketchPrompt(footwearInput());
    expect(withRef).toContain('FINAL REMINDER');
    expect(withoutRef).not.toContain('FINAL REMINDER');
  });

  // A real, reported follow-up: two shoes sketched on separate occasions
  // faced opposite directions (one toe-left, one toe-right), because
  // nothing pinned a consistent facing direction and each reference photo
  // happened to face its own way.
  it('mandates a consistent left-facing orientation regardless of which way the reference photo faces', () => {
    const prompt = buildClosetItemSketchPrompt(footwearInput({ hasReferenceImage: true }));
    expect(prompt).toContain('ALWAYS orient the shoe facing LEFT');
    expect(prompt).toContain('mirror it if the reference photo faces the other way');
    expect(prompt).toContain('FINAL REMINDER');
    expect(prompt.match(/facing LEFT|facing left/gi)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });
});

// A real, reported bug: real pleated wide-leg trousers (a consistent,
// generous width all the way to the hem) were rendered as dramatic 70s
// bell-bottoms (progressively widening toward the hem).
describe('buildClosetItemSketchPrompt — wide-leg vs. flared/bell-bottom trousers (garment)', () => {
  it('includes a DO-NOT line against conflating a wide-leg silhouette with a flared/bell-bottom one', () => {
    const prompt = buildClosetItemSketchPrompt({
      category: 'garment',
      type: 'pleated wide-leg trousers',
      color: 'beige',
      silhouette: 'straight wide-leg trouser with deep front pleats, no flare at the hem',
      mustPreserve: ['consistent wide-leg width, no bell-bottom flare at the hem'],
    });
    expect(prompt).toContain('flared/bell-bottom shape that progressively widens toward the hem');
  });
});

// A real, reported follow-up: the vision-schema fix above wasn't enough on
// its own -- the vision model's free-text silhouette can still come out
// ambiguous, and the image model carries a strong "wide pants = bell-
// bottoms" training prior a single mustPreserve/DO-NOT mention didn't
// reliably override. This hard, keyword-triggered constraint is
// independent of how well the vision model's own wording came out --
// mirrors closet-outfit-sketch.prompts.ts's sleeveLengthRule.
describe('buildClosetItemSketchPrompt — deterministic trouser silhouette hard constraint (F7 follow-up)', () => {
  it('adds a HARD CONSTRAINT + FINAL REMINDER for wide-leg trousers with no explicit flare wording', () => {
    const prompt = buildClosetItemSketchPrompt({
      category: 'garment',
      type: 'pleated wide-leg trousers',
      color: 'beige',
      silhouette: 'straight wide-leg trouser with deep front pleats, no flare at the hem',
      mustPreserve: [],
    });
    expect(prompt).toContain('TROUSER SILHOUETTE — HARD CONSTRAINT');
    expect(prompt).toContain('NOT a flared or bell-bottom one');
    expect(prompt).toContain('FINAL REMINDER: this trouser has a STRAIGHT/WIDE-LEG silhouette');
  });

  it('does not add the override when the trouser is genuinely described as flared/bell-bottom', () => {
    const prompt = buildClosetItemSketchPrompt({
      category: 'garment',
      type: 'flared bell-bottom trousers',
      color: 'denim blue',
      silhouette: 'flared/bell-bottom, leg progressively widens toward the hem',
      mustPreserve: [],
    });
    expect(prompt).not.toContain('TROUSER SILHOUETTE — HARD CONSTRAINT');
  });

  it('does not add the override for a non-trouser garment', () => {
    const prompt = buildClosetItemSketchPrompt({
      category: 'garment',
      type: 'crewneck sweater',
      color: 'navy',
      silhouette: 'wide, relaxed boxy fit',
      mustPreserve: [],
    });
    expect(prompt).not.toContain('TROUSER SILHOUETTE — HARD CONSTRAINT');
  });

  it('does not add the override when there is no wide/straight/relaxed signal at all', () => {
    const prompt = buildClosetItemSketchPrompt({
      category: 'garment',
      type: 'slim tapered chinos',
      color: 'olive',
      silhouette: 'slim tapered leg, narrows toward the ankle',
      mustPreserve: [],
    });
    expect(prompt).not.toContain('TROUSER SILHOUETTE — HARD CONSTRAINT');
  });
});
