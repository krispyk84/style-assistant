import { describe, expect, it } from 'vitest';
import {
  buildClosetOutfitsChoiceResponseSchema,
  closetOutfitsChoiceResponseSchema,
} from '../closet-outfit-schemas';

// WP1 (Dec 2026): the static closetOutfitsChoiceResponseSchema is looser than
// the generation-time JSON schema — chosenIds is an unconstrained record, so
// an invalid model response (an id never offered for its slot) parses cleanly
// and only fails later in the resolver, silently resolving to zero outfits.
// buildClosetOutfitsChoiceResponseSchema mirrors the JSON schema builders
// exactly (same slots, same required-ness, same per-slot enums), so an
// invalid response fails fast at parse time with a zod error (surfaced as
// OPENAI_SCHEMA_MISMATCH) instead.

const PARAMS = {
  slots: ['footwear', 'bottoms', 'primaryTop', 'secondaryTop', 'thermalLayer'],
  requiredSlots: ['footwear', 'bottoms', 'primaryTop'],
  idsBySlot: {
    footwear: ['shoes-1'],
    bottoms: ['trousers-1'],
    primaryTop: ['shirt-1'],
    secondaryTop: ['blazer-1', 'sweater-1'],
    thermalLayer: ['sweater-1'],
  },
  accessoryIds: ['belt-1'],
};

function validOutfit(overrides: Record<string, unknown> = {}) {
  return {
    index: 0,
    title: 'Layered',
    whyItWorks: 'works',
    chosenIds: {
      footwear: 'shoes-1',
      bottoms: 'trousers-1',
      primaryTop: 'shirt-1',
      secondaryTop: 'sweater-1',
      thermalLayer: null,
    },
    accessoryIds: ['belt-1'],
    primaryVibe: 'SPICY_CONFIDENT',
    ...overrides,
  };
}

describe('buildClosetOutfitsChoiceResponseSchema (WP1)', () => {
  it('parses a valid generateOutfits response', () => {
    const schema = buildClosetOutfitsChoiceResponseSchema({ ...PARAMS, includePrimaryVibe: true });
    const parsed = schema.safeParse({ outfits: [validOutfit()] });
    expect(parsed.success).toBe(true);
  });

  it('fails fast when a chosen id was never offered for its slot', () => {
    const schema = buildClosetOutfitsChoiceResponseSchema({ ...PARAMS, includePrimaryVibe: true });
    // blazer-1 was offered for secondaryTop, not primaryTop.
    const parsed = schema.safeParse({
      outfits: [validOutfit({ chosenIds: { footwear: 'shoes-1', bottoms: 'trousers-1', primaryTop: 'blazer-1', secondaryTop: null, thermalLayer: null } })],
    });
    expect(parsed.success).toBe(false);
  });

  it('fails fast when an accessory id was never offered', () => {
    const schema = buildClosetOutfitsChoiceResponseSchema({ ...PARAMS, includePrimaryVibe: true });
    const parsed = schema.safeParse({ outfits: [validOutfit({ accessoryIds: ['scarf-9'] })] });
    expect(parsed.success).toBe(false);
  });

  it('allows null for optional slots and rejects null for required slots', () => {
    const schema = buildClosetOutfitsChoiceResponseSchema({ ...PARAMS, includePrimaryVibe: true });
    const optionalNull = schema.safeParse({ outfits: [validOutfit()] });
    expect(optionalNull.success).toBe(true);
    const requiredNull = schema.safeParse({
      outfits: [validOutfit({ chosenIds: { footwear: null, bottoms: 'trousers-1', primaryTop: 'shirt-1', secondaryTop: null, thermalLayer: null } })],
    });
    expect(requiredNull.success).toBe(false);
  });

  it('requires primaryVibe for generateOutfits but not for variations', () => {
    const withVibe = buildClosetOutfitsChoiceResponseSchema({ ...PARAMS, includePrimaryVibe: true });
    const withoutVibe = buildClosetOutfitsChoiceResponseSchema({ ...PARAMS, includePrimaryVibe: false });
    const noVibeOutfit = validOutfit();
    delete (noVibeOutfit as Record<string, unknown>).primaryVibe;
    // generateOutfits: primaryVibe is required (the JSON schema asks for it).
    expect(withVibe.safeParse({ outfits: [noVibeOutfit] }).success).toBe(false);
    // variations: the JSON schema forbids primaryVibe, so the zod schema must
    // not require it — the static schema wrongly did, so a valid variations
    // response could never parse. This is the latent mismatch the builder fixes.
    expect(withoutVibe.safeParse({ outfits: [noVibeOutfit] }).success).toBe(true);
  });

  it('rejects an empty outfits array (minItems 1)', () => {
    const schema = buildClosetOutfitsChoiceResponseSchema({ ...PARAMS, includePrimaryVibe: true });
    expect(schema.safeParse({ outfits: [] }).success).toBe(false);
  });

  it('the static schema still accepts an id outside the offered set (documents why the builder exists)', () => {
    // The static schema is kept for backwards compatibility, but it cannot
    // fail fast — this test pins that known looseness so nobody mistakes it
    // for the enforcement point.
    const parsed = closetOutfitsChoiceResponseSchema.safeParse({
      outfits: [validOutfit({ chosenIds: { footwear: 'shoes-1', bottoms: 'trousers-1', primaryTop: 'never-offered', secondaryTop: null, thermalLayer: null } })],
    });
    expect(parsed.success).toBe(true);
  });
});
