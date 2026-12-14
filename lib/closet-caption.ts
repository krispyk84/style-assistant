// ── Dense-grid garment captions (Project Swiss Package 05 — #26) ────────────
//
// At the 4-column Closet density a tile is ~80pt wide, so a full stored
// title ("Navy wool blazer with patch pockets, slim fit") truncates to a
// fragment. The caption there is a deterministic, display-only compaction:
//   1. the shared `shortenGarmentDisplayName` (filler words, shade collapse,
//      sentence case — the same rules "The pieces." grid uses), then
//   2. a closet-only step that drops trailing qualifier clauses — anything
//      after a comma, " with ", " by ", " for " or " in " — which name
//      details or provenance, never the garment itself.
// Never an AI call and never a stored-data edit: the full title stays in the
// tile's accessibility label and in Item Detail. If compaction would leave
// nothing meaningful (fewer than two characters), the shortened name is used.
import { shortenGarmentDisplayName } from '@/lib/garment-display-name';

const QUALIFIER_BOUNDARY = /\s*,\s*|\s+(?:with|by|for|in)\s+/i;

export function compactClosetCaption(title: string): string {
  const shortened = shortenGarmentDisplayName(title) || title;
  const head = shortened.split(QUALIFIER_BOUNDARY)[0]?.trim() ?? '';
  return head.length >= 2 ? head : shortened;
}
