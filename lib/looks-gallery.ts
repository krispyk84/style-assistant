// ── Looks gallery row construction ────────────────────────────────────────────
//
// WP2 (Looks gallery — Editorial Collection): the gallery is a two-column
// editorial grid built as explicit paired rows — the same construction
// DESIGN.md mandates for PiecesGrid and the Closet gallery (never a single
// `flexWrap` container of percentage-width tiles; the wrap-based version
// was a real on-device bug: two ~48.5%-wide tiles plus a main-axis gap
// sums to just over 100% of the row, silently pushing every second tile
// onto its own row). An odd final row is padded by the renderer with an
// invisible `flex: 1` spacer so its tile keeps an ordinary grid position.
//
// Kept dependency-free (no React Native import) so the row math stays
// directly unit-testable.

export const LOOKS_GALLERY_COLUMNS = 2;

/** Split a flat gallery list into explicit two-column rows, in order. */
export function chunkLooksIntoRows<T>(items: readonly T[]): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += LOOKS_GALLERY_COLUMNS) {
    rows.push([...items.slice(i, i + LOOKS_GALLERY_COLUMNS)]);
  }
  return rows;
}
