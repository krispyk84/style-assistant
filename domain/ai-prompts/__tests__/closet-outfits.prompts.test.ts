import { describe, expect, it } from 'vitest';

import { buildClosetOutfitsChoiceSystemPrompt } from '../closet-outfits.prompts';

// F7: the neck-treatment conflict rule used to be independently inlined
// here (and in trips.prompts.ts), drifting apart from the shared
// buildNeckTreatmentConflictRule() that outfits.prompts.ts already used —
// now consolidated onto the one shared copy.
describe('buildClosetOutfitsChoiceSystemPrompt — neck treatment conflict', () => {
  it('includes the shared neck-treatment conflict rule', () => {
    const instructions = buildClosetOutfitsChoiceSystemPrompt();
    expect(instructions).toContain('exactly ONE neck treatment');
  });
});
