// Deliberately independent of any backend validation schema (unlike the
// original backend-only version of this file) — this is shared domain
// logic, consumed by both the backend and (eventually) the on-device app,
// so it must not depend on a Prisma/Express-side zod schema file. The two
// generic type parameters below are structurally compatible with whatever
// richer item/suggestion shape each caller already has (e.g. the backend's
// ClosetMatchPayload['items']/['suggestions']) — callers pass their real,
// richer objects in and get them back out with full type information
// intact; only `id`/`category` are actually required by this module.

export type ClosetMatchCandidateItem = {
  id: string;
  category: string;
};

export type ClosetMatchSuggestion = {
  category?: string;
};

// ── OutfitPieceCategory → closet item category mapping ────────────────────────
// Maps the structured category enum (from the LLM's structured output) to the
// closet item category strings stored in the DB. Used to pre-filter candidates
// before the LLM matching step so category is a hard gate, not inferred from text.

export const OUTFIT_TO_CLOSET_CATEGORY_MAP: Record<string, string[]> = {
  Bag:               ['Bag'],
  Belt:              ['Belt'],
  Blazer:            ['Blazer', 'Sports Jacket'],
  Boots:             ['Boots'],
  Cardigan:          ['Cardigan'],
  Coat:              ['Coat'],
  Denim:             ['Denim'],
  Gloves:            ['Gloves'],
  Hoodie:            ['Hoodie'],
  Knitwear:          ['Knitwear'],
  Loafers:           ['Loafers'],
  Outerwear:         ['Outerwear', 'Jacket'],
  Overshirt:         ['Overshirt'],
  Polo:              ['Polo'],
  Scarf:             ['Scarf'],
  Shirt:             ['Shirt'],
  Shoes:             ['Shoes'],
  Shorts:            ['Shorts'],
  Sneakers:          ['Sneakers'],
  Suit:              ['Suit'],
  Sunglasses:        ['Sunglasses'],
  Sweatpants:        ['Sweatpants'],
  Sweatshirt:        ['Sweatshirt'],
  'Swim Shirt':      ['Swim Shirt'],
  'Swimming Shorts': ['Swimming Shorts', 'Shorts'],
  'T-Shirt':         ['T-Shirt'],
  'Tank Top':        ['Tank Top'],
  Trousers:          ['Trousers'],
  Vest:              ['Vest'],
  Watch:             ['Watch'],
};

export function filterCandidatesPerSuggestion<
  TItem extends ClosetMatchCandidateItem,
  TSuggestion extends ClosetMatchSuggestion,
>(suggestions: TSuggestion[], availableItems: TItem[]): TItem[][] {
  return suggestions.map((s) => {
    if (!s.category) return availableItems;
    const compatibleCategories = OUTFIT_TO_CLOSET_CATEGORY_MAP[s.category];
    if (!compatibleCategories) return availableItems;
    const filtered = availableItems.filter((item) => compatibleCategories.includes(item.category));
    // If no items survive the category filter, return empty (LLM should return null)
    return filtered;
  });
}

export function buildCandidateItemsForLlm<TItem extends ClosetMatchCandidateItem>(
  availableItems: TItem[],
  candidatesPerSuggestion: TItem[][],
): TItem[] {
  const candidateItemIds = new Set(candidatesPerSuggestion.flatMap((c) => c.map((i) => i.id)));
  return availableItems.filter((item) => candidateItemIds.has(item.id));
}
