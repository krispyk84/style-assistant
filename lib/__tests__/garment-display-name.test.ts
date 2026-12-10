import { describe, expect, it } from 'vitest';

import { shortenGarmentDisplayName, toSentenceCase } from '../garment-display-name';

// DESIGN.md's "Editorial Copywriting" section gives these exact before/after
// pairs as the desired style — a deterministic heuristic, never a second AI
// call. See the file header for why one compound-color case ("pebble-grey")
// is intentionally approximate rather than exact.
describe('shortenGarmentDisplayName', () => {
  it('converts title case to sentence case with no other changes needed', () => {
    expect(shortenGarmentDisplayName('Stone Bomber Jacket')).toBe('Stone bomber jacket');
  });

  it('drops filler words and a redundant trailing category word', () => {
    expect(shortenGarmentDisplayName('Textured off-white knit polo shirt')).toBe('Off-white knit polo');
  });

  it('drops an intensity qualifier before a color and leads with the color', () => {
    expect(shortenGarmentDisplayName('Tailored light taupe tapered trousers')).toBe('Taupe tailored trousers');
  });

  it('drops a redundant generic base color after a more specific shade word', () => {
    expect(shortenGarmentDisplayName('Soft sage green crew socks')).toBe('Sage crew socks');
  });

  it('drops filler words with the color already leading', () => {
    expect(shortenGarmentDisplayName('Clean white leather minimalist sneakers')).toBe('White leather sneakers');
  });

  it('drops a filler material qualifier before the garment noun', () => {
    expect(shortenGarmentDisplayName('Matte silver link bracelet watch')).toBe('Silver bracelet watch');
  });

  it('never alters a short, already-concise name', () => {
    expect(shortenGarmentDisplayName('Navy chinos')).toBe('Navy chinos');
  });

  it('never indiscriminately drops a distinguishing material word', () => {
    expect(shortenGarmentDisplayName('Brown suede loafers')).toBe('Brown suede loafers');
  });

  it('drops a redundant trailing "bag" after a specific bag type', () => {
    expect(shortenGarmentDisplayName('Black Leather Tote Bag')).toBe('Black leather tote');
  });

  it('normalizes American "gray" to "grey" and drops a redundant trailing "sweater" after "turtleneck"', () => {
    expect(shortenGarmentDisplayName('Gray cashmere turtleneck sweater')).toBe('Grey cashmere turtleneck');
  });
});

describe('toSentenceCase', () => {
  it('uppercases only the first letter and lowercases the rest', () => {
    expect(toSentenceCase('TUMI Alpha Bravo Leather Backpack')).toBe('Tumi alpha bravo leather backpack');
  });

  it('leaves an already sentence-cased name unchanged', () => {
    expect(toSentenceCase('Navy chinos')).toBe('Navy chinos');
  });

  it('trims surrounding whitespace', () => {
    expect(toSentenceCase('  Black leather tote  ')).toBe('Black leather tote');
  });

  it('returns an empty string unchanged', () => {
    expect(toSentenceCase('')).toBe('');
    expect(toSentenceCase('   ')).toBe('');
  });

  it('does not shorten or drop words — it only fixes casing', () => {
    expect(toSentenceCase('Textured off-white knit polo shirt')).toBe('Textured off-white knit polo shirt');
  });
});
