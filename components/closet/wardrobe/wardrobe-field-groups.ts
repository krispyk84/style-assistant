import { extractGarmentGroup } from '@/lib/closet-match-scoring';

// ── Category-aware wardrobe field presentation ───────────────────────────────
//
// Not every attribute applies equally to every item — a bag doesn't need
// personal fit, a watch doesn't need silhouette, sunglasses need their own
// lens/frame fields. Deliberately reuses the closet-matching engine's own
// garment-group taxonomy (lib/closet-match-scoring.ts's extractGarmentGroup,
// backed by lib/closet-match-taxonomy.ts) rather than inventing a second,
// competing classification — the same precedent lib/garment-illustration.ts
// already set for resolving a category to an illustration.

export type WardrobeStylingField = 'colorFamily' | 'formality' | 'weight' | 'pattern' | 'season' | 'silhouette' | 'lensShape' | 'frameColor';

const ALL_STYLING_FIELDS: WardrobeStylingField[] = ['colorFamily', 'formality', 'weight', 'pattern', 'season', 'silhouette'];

// Groups with no meaningful cut/silhouette concept.
const NO_SILHOUETTE_GROUPS = new Set(['bag', 'watch', 'sunglasses', 'belt', 'socks', 'tie', 'pocket-square']);
// Groups that aren't a fabric garment, so "weight" (lightweight/midweight/heavyweight) doesn't apply.
const NO_WEIGHT_GROUPS = new Set(['watch', 'sunglasses', 'belt']);
// Groups with no printable surface — a watch doesn't have a "pattern".
const NO_PATTERN_GROUPS = new Set(['watch']);
// Groups with no real formality register of their own.
const NO_FORMALITY_GROUPS = new Set(['watch']);

/** Returns which Styling details fields apply for this item's category/subcategory, and in what order. */
export function getWardrobeStylingFields(category: string, subcategory: string): WardrobeStylingField[] {
  const group = extractGarmentGroup(`${category} ${subcategory}`);

  const fields = ALL_STYLING_FIELDS.filter((field) => {
    if (!group) return true;
    if (field === 'silhouette' && NO_SILHOUETTE_GROUPS.has(group)) return false;
    if (field === 'weight' && NO_WEIGHT_GROUPS.has(group)) return false;
    if (field === 'pattern' && NO_PATTERN_GROUPS.has(group)) return false;
    if (field === 'formality' && NO_FORMALITY_GROUPS.has(group)) return false;
    return true;
  });

  if (group === 'sunglasses') fields.push('lensShape', 'frameColor');

  return fields;
}

// Groups with no "how does it fit the wearer" concept.
const NO_PERSONAL_FIT_GROUPS = new Set(['bag', 'watch', 'sunglasses', 'belt', 'scarf']);

/** Returns true when Personal fit (fitStatus) applies to this item's category/subcategory. */
export function wardrobeItemHasPersonalFit(category: string, subcategory: string): boolean {
  const group = extractGarmentGroup(`${category} ${subcategory}`);
  return !group || !NO_PERSONAL_FIT_GROUPS.has(group);
}

// ── Read-only presentation rules (Project Swiss Package 05 — #41) ──────────
// Closet Item Detail's VIEW mode only; edit mode and Add to Closet's review
// step always show every row as an input. Nothing here touches stored data
// — these decide what a row SHOWS, never what is saved.

// "One Size" and its shorthand forms: a size that carries no information.
const ONE_SIZE_VALUES = new Set(['one size', 'onesize', 'one-size', 'os', 'o/s', 'one size fits all', 'osfa', 'n/a', 'na']);

/** True when a stored size is a "one size" marker rather than a real size. */
export function isOneSizeValue(size: string | null | undefined): boolean {
  return ONE_SIZE_VALUES.has((size ?? '').trim().toLowerCase().replace(/\s+/g, ' '));
}

/**
 * Whether the read-only Size row should render. Never for an empty value
 * (no bare "—"), and never for "One Size" on an item whose category has no
 * personal-fit concept (a bag, a watch, sunglasses, a belt, a scarf) — on a
 * duffel, "Size: One Size" reads as a database field, not information.
 * A garment with personal fit keeps a "One size" value: there it is real.
 */
export function shouldShowSizeInView(category: string, subcategory: string, size: string | null | undefined): boolean {
  if (!(size ?? '').trim()) return false;
  if (isOneSizeValue(size) && !wardrobeItemHasPersonalFit(category, subcategory)) return false;
  return true;
}

/**
 * True when the free-text primary colour says exactly what the colour
 * family already says ("Navy" / navy) — the two rows would duplicate each
 * other, so the read-only view keeps only the colour-family swatch. A more
 * specific colour ("Midnight navy", "Ecru") is NOT a duplicate and keeps
 * its own row: they are merged only when identical.
 */
export function colorRepeatsColorFamily(primaryColor: string | null | undefined, colorFamily: string | null | undefined): boolean {
  const color = (primaryColor ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const family = (colorFamily ?? '').trim().toLowerCase();
  if (!color || !family) return false;
  const normalize = (value: string) => value.replace(/gray/g, 'grey');
  return normalize(color) === normalize(family);
}
