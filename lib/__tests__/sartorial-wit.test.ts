import { describe, expect, it } from 'vitest';

import {
  createShuffledDeck,
  createThemedDeck,
  nextEntry,
  nextThemedEntry,
  SARTORIAL_WIT,
  SARTORIAL_WIT_THEMES,
  type SartorialWitTheme,
} from '../sartorial-wit';

// lib/sartorial-wit.ts is pure (no React Native imports), so this runs in
// the default node environment with no mocks. It pins the deck contract
// the hook depends on — full coverage before any repeat, no repeat across
// the reshuffle boundary, a theme filter that degrades to the full deck —
// and the library's content rules.

describe('SARTORIAL_WIT — content lint', () => {
  it('has 30 starter entries, three per theme', () => {
    expect(SARTORIAL_WIT).toHaveLength(30);
    const perTheme = new Map<SartorialWitTheme, number>();
    for (const entry of SARTORIAL_WIT) {
      perTheme.set(entry.theme, (perTheme.get(entry.theme) ?? 0) + 1);
    }
    expect([...perTheme.keys()].sort()).toEqual([...SARTORIAL_WIT_THEMES].sort());
    for (const theme of SARTORIAL_WIT_THEMES) {
      expect(perTheme.get(theme)).toBe(3);
    }
  });

  it('has unique ids', () => {
    const ids = SARTORIAL_WIT.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('uses only the ten known themes', () => {
    for (const entry of SARTORIAL_WIT) {
      expect(SARTORIAL_WIT_THEMES).toContain(entry.theme);
    }
  });

  it('has no duplicate text', () => {
    const texts = SARTORIAL_WIT.map((entry) => entry.text);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it('every entry is at most 140 characters', () => {
    for (const entry of SARTORIAL_WIT) {
      expect(entry.text.length).toBeLessThanOrEqual(140);
    }
  });

  it('every entry ends with a period', () => {
    for (const entry of SARTORIAL_WIT) {
      expect(entry.text.endsWith('.')).toBe(true);
    }
  });

  it('no entry contains emoji', () => {
    // Broad emoji / symbol ranges — a quotation must be plain text.
    const emoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}\u{FE0F}]/u;
    for (const entry of SARTORIAL_WIT) {
      expect(entry.text).not.toMatch(emoji);
    }
  });

  it('no entry carries a real-person attribution', () => {
    // No "— Name" sign-off and no "Name said" / "said Name" attribution.
    for (const entry of SARTORIAL_WIT) {
      expect(entry.text).not.toMatch(/—\s*[A-Z]/);
      expect(entry.text).not.toMatch(/\b[A-Z][a-z]+ said\b/);
      expect(entry.text).not.toMatch(/\bsaid [A-Z][a-z]+\b/);
    }
  });

  it('no entry bashes a brand', () => {
    const brands = [
      'Gucci', 'Prada', 'Louis Vuitton', 'Chanel', 'Hermès', 'Hermes', 'Dior',
      'Zara', 'H&M', 'Uniqlo', 'Nike', 'Adidas', 'Armani', 'Versace', 'Burberry',
    ];
    for (const entry of SARTORIAL_WIT) {
      for (const brand of brands) {
        expect(entry.text).not.toContain(brand);
      }
    }
  });
});

describe('createShuffledDeck', () => {
  it('covers every entry exactly once', () => {
    const deck = createShuffledDeck();
    expect(deck).toHaveLength(SARTORIAL_WIT.length);
    expect(new Set(deck).size).toBe(SARTORIAL_WIT.length);
    expect([...deck].sort()).toEqual(SARTORIAL_WIT.map((entry) => entry.id).sort());
  });

  it('shuffles — two decks are not the same order', () => {
    // Fisher-Yates over 30 ids: identical order twice is ~1 in 30!.
    const first = createShuffledDeck();
    const second = createShuffledDeck();
    expect(first).not.toEqual(second);
  });

  it('honours the exclusion set', () => {
    const deck = createShuffledDeck(['wit-01', 'wit-02', 'wit-03']);
    expect(deck).not.toContain('wit-01');
    expect(deck).not.toContain('wit-02');
    expect(deck).not.toContain('wit-03');
    expect(deck).toHaveLength(SARTORIAL_WIT.length - 3);
  });

  it('falls back to a full deck when everything is excluded', () => {
    const deck = createShuffledDeck(SARTORIAL_WIT.map((entry) => entry.id));
    expect(deck).toHaveLength(SARTORIAL_WIT.length);
  });
});

describe('nextEntry — deck dealing', () => {
  it('deals the whole deck before any repeat', () => {
    let deck = createShuffledDeck();
    const seen: string[] = [];
    for (let i = 0; i < SARTORIAL_WIT.length; i += 1) {
      const dealt = nextEntry(deck);
      seen.push(dealt.entry.id);
      deck = dealt.deck;
    }
    expect(new Set(seen).size).toBe(SARTORIAL_WIT.length);
    expect(deck).toHaveLength(0);
  });

  it('never repeats across the reshuffle boundary', () => {
    let deck = createShuffledDeck();
    let lastShownId: string | null = null;
    // Two full decks plus a few more — every boundary is exercised.
    for (let i = 0; i < SARTORIAL_WIT.length * 2 + 5; i += 1) {
      const dealt = nextEntry(deck, lastShownId);
      expect(dealt.entry.id).not.toBe(lastShownId);
      lastShownId = dealt.entry.id;
      deck = dealt.deck;
    }
  });

  it('reshuffles an empty deck instead of throwing', () => {
    const dealt = nextEntry([], 'wit-01');
    expect(dealt.entry.id).not.toBe('wit-01');
    // Reshuffled full deck minus the excluded id, minus the dealt entry.
    expect(dealt.deck).toHaveLength(SARTORIAL_WIT.length - 2);
  });

  it('never deals the just-shown entry sitting on top of a non-empty deck', () => {
    // The themed sub-deck fallback shape: a full deck built before the
    // themed run still holds the entry just shown, on top.
    const deck = ['wit-05', 'wit-01', 'wit-02'];
    const dealt = nextEntry(deck, 'wit-05');
    expect(dealt.entry.id).not.toBe('wit-05');
    // The skipped id is moved to the back, not dropped.
    expect(dealt.deck).toHaveLength(2);
    expect(dealt.deck).toContain('wit-05');
  });
});

describe('theme filter', () => {
  it('a themed deck holds only that theme', () => {
    for (const theme of SARTORIAL_WIT_THEMES) {
      const deck = createThemedDeck(theme);
      expect(deck).toHaveLength(3);
      for (const id of deck) {
        expect(SARTORIAL_WIT.find((entry) => entry.id === id)?.theme).toBe(theme);
      }
    }
  });

  it('nextThemedEntry returns only that theme, then null when exhausted', () => {
    const theme: SartorialWitTheme = 'tailoring';
    let deck = createThemedDeck(theme);
    for (let i = 0; i < 3; i += 1) {
      const dealt = nextThemedEntry(deck);
      expect(dealt).not.toBeNull();
      expect(dealt!.entry.theme).toBe(theme);
      deck = dealt!.deck;
    }
    expect(deck).toHaveLength(0);
    expect(nextThemedEntry(deck)).toBeNull();
  });

  it('a fully excluded theme falls back to the full deck via nextEntry', () => {
    // Simulate the hook's fallback: themed deck empty → deal from full deck.
    const themedDeck = createThemedDeck('tailoring', ['wit-04', 'wit-05', 'wit-06']);
    expect(themedDeck).toHaveLength(0);
    expect(nextThemedEntry(themedDeck)).toBeNull();
    const dealt = nextEntry(createShuffledDeck());
    expect(dealt.entry).toBeTruthy();
  });
});
