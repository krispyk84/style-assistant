// ── Sartorial Wit — the local library of short style observations ─────────
//
// Pure, no React Native imports (same pattern as lib/week-days.ts and
// lib/garment-display-name.ts), so it stays directly unit-testable.
//
// The library is the sanctioned exception to DESIGN.md's "never a rotating
// list of unrelated messages" rule (see the "Sartorial Wit" subsection under
// "Motion, Loading & Progress"): the observations are decorative only, never
// replace the operational status line, and only ever rotate inside the one
// full-screen generation loader, whose lifetime is bounded by the first
// recommendation being ready. See hooks/use-sartorial-wit.ts (the only
// timer owner) and components/ui/sartorial-wit.tsx (the only presenter).
//
// Content rules (enforced by lib/__tests__/sartorial-wit.test.ts):
// every entry is at most 140 characters, ends with a period, has no emoji,
// no real-person attribution, and no brand-bashing. Ids are unique and
// stable ("wit-01".."wit-30"); the array is structured for growth to
// 100-150 entries later (~10-15 per theme) — that expansion is a separate
// task, not this one.
//
// Provenance: the 30 starters are original observations written for this
// library. They do NOT restore any of the 27 deleted
// `extendedFashionLoadingMessages` (removed in commit 39ea3801, Dec 6 2026)
// and do NOT reuse any of the 20 tone examples in the Corrective Pass
// brief — those are tone reference only.

/** The ten themes of the library, exactly as specified in the brief. */
export type SartorialWitTheme =
  | 'sartorial-philosophy'
  | 'tailoring'
  | 'wardrobe-restraint'
  | 'italian-elegance'
  | 'colour-coordination'
  | 'quiet-luxury'
  | 'seasonal-dressing'
  | 'gentle-humour'
  | 'fabric-appreciation'
  | 'wardrobe-wisdom';

/** The ten themes, in display order — the runtime companion to the union. */
export const SARTORIAL_WIT_THEMES: readonly SartorialWitTheme[] = [
  'sartorial-philosophy',
  'tailoring',
  'wardrobe-restraint',
  'italian-elegance',
  'colour-coordination',
  'quiet-luxury',
  'seasonal-dressing',
  'gentle-humour',
  'fabric-appreciation',
  'wardrobe-wisdom',
] as const;

export type SartorialWitEntry = {
  id: string;
  theme: SartorialWitTheme;
  text: string;
};

/**
 * The starter library: 30 original observations, three per theme.
 * Structured for growth to 100-150 later — append entries with the next
 * free id; nothing here depends on the array's length or order.
 */
export const SARTORIAL_WIT: readonly SartorialWitEntry[] = [
  // Sartorial philosophy
  { id: 'wit-01', theme: 'sartorial-philosophy', text: 'Style is what remains when the label comes off.' },
  { id: 'wit-02', theme: 'sartorial-philosophy', text: 'A man is rarely overdressed. He is usually underconsidered.' },
  { id: 'wit-03', theme: 'sartorial-philosophy', text: 'Dressing well is not vanity. It is manners, worn outward.' },
  // Tailoring
  { id: 'wit-04', theme: 'tailoring', text: 'A shoulder that fits is worth more than a logo that shouts.' },
  { id: 'wit-05', theme: 'tailoring', text: "The tailor's real skill is knowing what not to alter." },
  { id: 'wit-06', theme: 'tailoring', text: 'A jacket should follow the shoulder, not redesign it.' },
  // Wardrobe restraint
  { id: 'wit-07', theme: 'wardrobe-restraint', text: 'Ten things you wear beat forty things you own.' },
  { id: 'wit-08', theme: 'wardrobe-restraint', text: 'The hardest item to buy is the one you already have twice.' },
  { id: 'wit-09', theme: 'wardrobe-restraint', text: 'A small wardrobe, worn often, is not a compromise. It is a decision.' },
  // Italian elegance
  { id: 'wit-10', theme: 'italian-elegance', text: 'The Italians dress as though the afternoon might matter.' },
  { id: 'wit-11', theme: 'italian-elegance', text: 'Sprezzatura is a rehearsed accident. The rehearsal is the point.' },
  { id: 'wit-12', theme: 'italian-elegance', text: 'An unstructured jacket is structure, politely declined.' },
  // Colour and coordination
  { id: 'wit-13', theme: 'colour-coordination', text: 'Navy and grey have never once disagreed in public.' },
  { id: 'wit-14', theme: 'colour-coordination', text: 'A second colour should be invited, not smuggled in.' },
  { id: 'wit-15', theme: 'colour-coordination', text: 'Brown shoes with a navy suit: a small rebellion, long since pardoned.' },
  // Quiet luxury
  { id: 'wit-16', theme: 'quiet-luxury', text: 'Luxury whispers. That is rather the point of it.' },
  { id: 'wit-17', theme: 'quiet-luxury', text: 'The most expensive-looking thing in a room is usually the simplest.' },
  { id: 'wit-18', theme: 'quiet-luxury', text: 'If it needs a logo to be noticed, it was not noticed.' },
  // Seasonal dressing
  { id: 'wit-19', theme: 'seasonal-dressing', text: 'Linen in July is not a choice. It is a surrender, gracefully made.' },
  { id: 'wit-20', theme: 'seasonal-dressing', text: 'An overcoat earns its keep in February and its praise in October.' },
  { id: 'wit-21', theme: 'seasonal-dressing', text: 'Dress for the weather you will actually meet, not the one you wish for.' },
  // Gentle fashion humour
  { id: 'wit-22', theme: 'gentle-humour', text: 'Socks are the one place a serious man is allowed a small joke.' },
  { id: 'wit-23', theme: 'gentle-humour', text: 'Nobody has ever been harmed by a well-chosen belt. The same cannot be said of a novelty one.' },
  { id: 'wit-24', theme: 'gentle-humour', text: 'Trends arrive loudly and leave quietly. The suit stays for dinner.' },
  // Fabric appreciation
  { id: 'wit-25', theme: 'fabric-appreciation', text: 'Cashmere does not announce itself. Your shoulders will know.' },
  { id: 'wit-26', theme: 'fabric-appreciation', text: 'Good wool holds a crease the way a good argument holds its shape.' },
  { id: 'wit-27', theme: 'fabric-appreciation', text: 'Cotton is honest. Linen is honest and slightly dishevelled, which is its charm.' },
  // Wardrobe wisdom
  { id: 'wit-28', theme: 'wardrobe-wisdom', text: 'Buy the coat for the winters you actually have.' },
  { id: 'wit-29', theme: 'wardrobe-wisdom', text: 'If you have to talk yourself into it, the shop has already won.' },
  { id: 'wit-30', theme: 'wardrobe-wisdom', text: 'The best-dressed man in the room is usually the one who stopped thinking about it an hour ago.' },
] as const;

const ENTRY_BY_ID = new Map<string, SartorialWitEntry>(SARTORIAL_WIT.map((entry) => [entry.id, entry]));

/** Fisher-Yates shuffle — the old biased `sort(() => Math.random() - 0.5)` must never be reused. */
function shuffledIds(ids: readonly string[]): string[] {
  const deck = [...ids];
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = deck[i]!;
    deck[i] = deck[j]!;
    deck[j] = tmp;
  }
  return deck;
}

/**
 * A shuffled deck of entry ids covering the whole library, minus any
 * `excludeIds` (the cross-session exclusion set — recently shown entries
 * the next shuffle should skip). If the exclusion would empty the deck,
 * the full library is shuffled instead, so the caller always gets a
 * usable deck.
 */
export function createShuffledDeck(excludeIds: readonly string[] = []): string[] {
  const excluded = new Set(excludeIds);
  const ids = SARTORIAL_WIT.map((entry) => entry.id).filter((id) => !excluded.has(id));
  if (ids.length === 0) return shuffledIds(SARTORIAL_WIT.map((entry) => entry.id));
  return shuffledIds(ids);
}

/**
 * A shuffled sub-deck of one theme's entry ids, minus any `excludeIds`.
 * May be empty (a theme fully excluded) — the caller falls back to the
 * full deck in that case; see `nextThemedEntry`.
 */
export function createThemedDeck(theme: SartorialWitTheme, excludeIds: readonly string[] = []): string[] {
  const excluded = new Set(excludeIds);
  return shuffledIds(
    SARTORIAL_WIT.filter((entry) => entry.theme === theme)
      .map((entry) => entry.id)
      .filter((id) => !excluded.has(id)),
  );
}

/**
 * Deal the next entry from a deck, in order. On exhaustion the deck is
 * reshuffled, excluding `lastShownId`, so there is no repeat across the
 * reshuffle boundary either. Returns the entry and the remaining deck
 * (the caller owns both — this function is pure).
 */
export function nextEntry(
  deck: readonly string[],
  lastShownId: string | null = null,
): { entry: SartorialWitEntry; deck: string[] } {
  let remaining = [...deck];
  if (remaining.length === 0) {
    remaining = createShuffledDeck(lastShownId ? [lastShownId] : []);
  }
  // A non-empty deck can still hold the just-shown id on top: the themed
  // sub-deck fallback deals from a full deck built BEFORE the themed run,
  // so the themed entries just shown are still in it. Dealing the top
  // card blind would repeat the entry on screen (~1-in-30 flake in the
  // hook's themed-fallback test). Move it to the back instead — the deck
  // keeps its size, no entry is dropped, and the no-immediate-repeat
  // invariant holds on every path, not just across reshuffles.
  if (lastShownId && remaining.length > 1 && remaining[0] === lastShownId) {
    remaining.push(remaining.shift()!);
  }
  const [id, ...rest] = remaining as [string, ...string[]];
  const entry = ENTRY_BY_ID.get(id);
  if (!entry) throw new Error(`Sartorial Wit: unknown entry id "${id}" in deck.`);
  return { entry, deck: rest };
}

/**
 * Deal the next entry from a theme's sub-deck. Returns `null` when the
 * sub-deck is exhausted — the caller falls back to the full deck
 * (`nextEntry`) rather than reshuffling the same theme, so a themed run
 * degrades to the uniform deck instead of repeating its three entries.
 */
export function nextThemedEntry(deck: readonly string[]): { entry: SartorialWitEntry; deck: string[] } | null {
  if (deck.length === 0) return null;
  const [id, ...rest] = deck as [string, ...string[]];
  const entry = ENTRY_BY_ID.get(id);
  if (!entry) throw new Error(`Sartorial Wit: unknown entry id "${id}" in themed deck.`);
  return { entry, deck: rest };
}
