// ── Brand normalization for display and search (Project Swiss Package 05) ──
//
// Finding #36: a garment's stored brand can be misspelled ("Speir & Mackay"
// for Spier & Mackay) or written inconsistently ("Spier and Mackay",
// "spier & mackay", stray spaces). Correcting the stored record is a data
// operation (DCR-01) and is NOT done here. This module is the code side
// (#41, plan 5.3/5.5): a presentation-time display form and a tolerant
// search key, both computed from the stored value without ever writing it.
//
// - `displayBrand` trims/collapses whitespace and maps a KNOWN misspelling
//   to its canonical spelling. It never changes the case of an unknown
//   brand (brands are stylized: "COS", "rag & bone").
// - `brandSearchKeys` returns the normalized match keys for a stored brand
//   — its own normalized form plus the canonical form when it is a known
//   variant — so a query for either spelling finds the piece.
//
// Edit mode always shows the raw stored value: the user edits real data,
// never this presentation.

/**
 * Known brand spelling variants → canonical display spelling. Keyed by the
 * normalized match key (see `normalizeBrandKey`). Add an entry only for a
 * confirmed real-world misspelling, never a guess.
 */
const CANONICAL_BRANDS: Record<string, string> = {
  speirandmackay: 'Spier & Mackay',
  spierandmackay: 'Spier & Mackay',
};

/**
 * A comparison key for brand text: lower-case, diacritics removed, "&"
 * read as "and", every non-alphanumeric character dropped. "Spier &
 * Mackay", "spier and mackay" and "Spier&Mackay" all share one key.
 */
export function normalizeBrandKey(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\+/g, ' and ')
    .replace(/[^a-z0-9]+/g, '');
}

/** Display form of a stored brand. Presentation only — never persisted. */
export function displayBrand(value: string | null | undefined): string {
  const collapsed = (value ?? '').replace(/\s+/g, ' ').trim();
  if (!collapsed) return '';
  return CANONICAL_BRANDS[normalizeBrandKey(collapsed)] ?? collapsed;
}

/**
 * Normalized search keys for a stored brand: its own key, plus the
 * canonical brand's key when the stored value is a known variant.
 */
export function brandSearchKeys(value: string | null | undefined): string[] {
  const own = normalizeBrandKey(value);
  if (!own) return [];
  const canonical = CANONICAL_BRANDS[own];
  const canonicalKey = canonical ? normalizeBrandKey(canonical) : null;
  return canonicalKey && canonicalKey !== own ? [own, canonicalKey] : [own];
}
