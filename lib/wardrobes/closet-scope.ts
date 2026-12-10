import type { ClosetItem } from '@/types/closet';

// ── Wardrobe scoping (F5) ───────────────────────────────────────────────────
// The browsing scope's member ids, tagged with the wardrobe they belong to,
// so a scope switch is explicit about which ids are current.

export type WardrobeMemberIds = {
  wardrobeId: string;
  ids: Set<string>;
};

/**
 * Scope the inventory to one wardrobe's members:
 * - no active wardrobe → the full closet (All my closet);
 * - active wardrobe with matching ids → only its members;
 * - active wardrobe with loading / stale ids → EMPTY, never the full list.
 *   The caller pairs the empty result with the skeleton (isScopeLoading),
 *   so the grid never flashes the full closet — or the previous scope's
 *   members — under the new wardrobe's header while its ids load.
 */
export function scopeItemsToWardrobe(
  items: ClosetItem[],
  activeWardrobeId: string | null,
  memberIds: WardrobeMemberIds | null,
): ClosetItem[] {
  if (!activeWardrobeId) return items;
  if (!memberIds || memberIds.wardrobeId !== activeWardrobeId) return [];
  return items.filter((i) => memberIds.ids.has(i.id));
}
