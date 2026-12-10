// Wardrobe-aware generation pass (Dec 2026) — the pre-generation sibling of
// CreateLookInput.anchorOutsideCollection (lib/outfits-ai/outfits-generation-
// service.ts), which only ever reports the conflict AFTER generation, on the
// stored response. This pure check lets Style a piece / Ask a Stylist show
// the same fact BEFORE the user taps Generate, so the exception (an anchor
// from outside the chosen wardrobe is allowed; its complements still come
// from inside the wardrobe) is something the user knowingly confirms rather
// than discovers after the fact.

/**
 * True when at least one of the given closet item ids is NOT a member of
 * the selected wardrobe. `memberIds: null` means "All my closet" is
 * selected — there is no wardrobe to be outside of, so this is always
 * false regardless of the anchor ids.
 */
export function isAnchorOutsideWardrobe(anchorClosetItemIds: string[], memberIds: Set<string> | null): boolean {
  if (!memberIds) return false;
  return anchorClosetItemIds.some((id) => !memberIds.has(id));
}
