import type { Href } from 'expo-router';

// ── "Outfit details" from the Immersive Outfit Viewer ───────────────────────
//
// DESIGN.md's "Immersive Outfit Viewer" → "Bidirectional navigation" section.
// A pure decision, extracted so it's regression-tested directly (the viewer
// component itself can't be rendered under this project's vitest setup —
// see lib/immersive-viewer-layout.ts's own header comment for why).
//
// Two cases, never a third:
// - The CALLING screen already presents this exact look's full Outfit
//   Details inline, right behind the modal (Results, Tier Detail, a Travel
//   Planner day card — each passes its own look id(s) via
//   `openedFromLookIds`). Pushing a new screen here would stack a duplicate
//   on top of the one already open — dismissing the viewer alone reveals it.
// - Otherwise (Home's hero, Week's day row, Looks/Lookbook — a thumbnail
//   with no inline breakdown, or the user swiped to a DIFFERENT look than
//   the one that opened the viewer), navigate to that look's own canonical
//   Outfit Details screen (`detailHref`).
//
// A look with neither `openedFromLookIds` membership nor a `detailHref`
// (a call site that hasn't wired either) degrades safely to a dismiss —
// never a crash, never a dead button.

export type OutfitDetailsDestination = { mode: 'dismiss' } | { mode: 'navigate'; href: Href };

export function resolveOutfitDetailsDestination(params: {
  lookId: string;
  detailHref?: Href | null;
  openedFromLookIds?: string[];
}): OutfitDetailsDestination {
  const alreadyShown = params.openedFromLookIds?.includes(params.lookId) ?? false;
  if (alreadyShown || !params.detailHref) return { mode: 'dismiss' };
  return { mode: 'navigate', href: params.detailHref };
}
