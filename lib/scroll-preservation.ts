// Browsing-context preservation across "inspect, then dismiss" (Project
// Swiss Package 01 / finding #33). Opening a sheet and dismissing it
// WITHOUT applying a change must leave the gallery exactly where it was;
// actually applying a change (density, organization, a category, a
// wardrobe) may legitimately reposition the list, so that case is never
// overridden. Pure + dependency-free so the decision is unit-testable.

/** What the list looked like when a sheet opened (or the grid was swapped out for search). */
export type BrowseSnapshot = {
  offsetY: number;
  /** Identity of the current view — see `buildClosetViewKey`. A different key means a change was applied. */
  viewKey: string;
};

/** Offsets within this many points count as "the same place" — float/rounding noise, not drift. */
export const SCROLL_RESTORE_TOLERANCE = 2;

/**
 * The offset to restore to, or null when nothing should move: no snapshot,
 * a change was applied (the view key differs — repositioning is legitimate),
 * or the list is already where it was.
 */
export function resolveScrollRestore(
  snapshot: BrowseSnapshot | null,
  current: BrowseSnapshot,
): number | null {
  if (!snapshot) return null;
  if (snapshot.viewKey !== current.viewKey) return null;
  if (Math.abs(snapshot.offsetY - current.offsetY) <= SCROLL_RESTORE_TOLERANCE) return null;
  return snapshot.offsetY;
}

/**
 * Everything that changes what the Closet grid shows, or how its rows are
 * chunked. Two snapshots with the same key describe the same rows, so a raw
 * offset restored between them lands on the same garment.
 */
export function buildClosetViewKey(view: {
  density: number;
  sortMode: string;
  selectedCategory: string | null;
  activeWardrobeId: string | null;
  isPairSelectMode: boolean;
  isBulkSelectMode: boolean;
}): string {
  return [
    `d${view.density}`,
    `s:${view.sortMode}`,
    `c:${view.selectedCategory ?? '*'}`,
    `w:${view.activeWardrobeId ?? '*'}`,
    view.isPairSelectMode ? 'pair' : '',
    view.isBulkSelectMode ? 'bulk' : '',
  ].join('|');
}
