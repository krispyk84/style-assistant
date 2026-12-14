import { describe, expect, it } from 'vitest';

import { buildStylistCommentaryRule, STYLIST_NOTE_COPY_STANDARDS } from '../base-stylist-rules';
import { buildClosetOutfitsChoiceSystemPrompt } from '../closet-outfits.prompts';
import { buildGenerateOutfitsInstructions, buildRegenerateTierInstructions } from '../outfits.prompts';

// Project Swiss Package 04 (#20, 4.4): future stylist notes read as
// specific human advice. Guidance only — no stored note is rewritten, and
// the note's structure (whyItWorks lead / Read more for stylingDirection +
// fitNotes) is unchanged.
describe('stylist note copy standards', () => {
  it('keeps the existing specificity rule and adds the copy standards to it', () => {
    const rule = buildStylistCommentaryRule();
    expect(rule).toMatch(/STYLIST COMMENTARY/);
    expect(rule).toMatch(/timeless elegance/);
    for (const line of STYLIST_NOTE_COPY_STANDARDS) expect(rule).toContain(line);
  });

  it('asks for a first sentence that stands alone — it is the excerpt shown before "Read more"', () => {
    expect(buildStylistCommentaryRule()).toMatch(/FIRST sentence must stand on its own/);
    expect(buildStylistCommentaryRule()).toMatch(/This outfit/);
  });

  it('ties advice to the practical context (occasion, weather, tier, starting piece)', () => {
    expect(buildStylistCommentaryRule()).toMatch(/occasion, the weather or season, the formality tier, and the starting piece/);
  });

  it('gives stylingDirection and fitNotes concrete jobs and bans AI filler phrasing', () => {
    const rule = buildStylistCommentaryRule();
    expect(rule).toMatch(/stylingDirection: one or two concrete how-to-wear instructions/);
    expect(rule).toMatch(/fitNotes: short, checkable fit points/);
    expect(rule).toMatch(/"effortlessly"/);
    expect(rule).toMatch(/No exclamation marks/);
  });

  it('reaches every generation path that writes the note (shared rule, not duplicated)', () => {
    const rule = buildStylistCommentaryRule();
    expect(buildGenerateOutfitsInstructions(['casual'])).toContain(rule);
    expect(buildRegenerateTierInstructions()).toContain(rule);
    expect(buildClosetOutfitsChoiceSystemPrompt(3)).toContain(rule);
  });
});
