// ── Wardrobe audit (Item 2 P1) ───────────────────────────────────────────────
//
// Pure domain rules for the non-destructive wardrobe audit: which audit
// fields apply to which garment group, which values are valid for each
// field, and how a vision suggestion is validated before anything is
// written. No I/O, no DB, no AI calls here — the service layer
// (lib/closet-ai/closet-audit-service.ts) and the runner
// (lib/closet-ai/closet-audit-runner.ts) own those.
//
// The audit's contract, in one place:
// - It NEVER writes title or category. Those stay exactly as recorded.
// - It only ever writes the five audit fields, and only into nullable
//   columns (migration 0004). Null means "not yet audited".
// - A suggestion is only applied when every field in it is valid for
//   that item's garment group (see sanitizeAuditSuggestion). An invalid
//   value is dropped, never coerced — a wrong structured subtype is
//   worse than a missing one, because the matcher trusts it.
// - The audit runs in one of two modes (ClosetAuditMode), chosen by
//   Karim. 'unset' is the default: analysis may fill the review queue,
//   but nothing is ever applied to closet_items until he picks a mode.

import { extractGarmentGroup } from '@/lib/closet-match-scoring';
import type {
  ClosetItemClosure,
  ClosetItemCollar,
  ClosetItemLayeringRole,
  ClosetItemLength,
  ClosetItemStructuredSubtype,
} from '@/types/closet';

/** The five fields the audit fills, in the order they render. */
export const AUDIT_FIELDS = ['length', 'structuredSubtype', 'layeringRole', 'closure', 'collar'] as const;
export type AuditField = (typeof AUDIT_FIELDS)[number];

/** The five audit values for one item — every field nullable (null = not suggested / not applicable). */
export type AuditSuggestion = {
  length: ClosetItemLength | null;
  structuredSubtype: ClosetItemStructuredSubtype | null;
  layeringRole: ClosetItemLayeringRole | null;
  closure: ClosetItemClosure | null;
  collar: ClosetItemCollar | null;
};

/** How the audit applies its results. 'unset' until Karim picks — analysis may queue, nothing applies. */
export type ClosetAuditMode = 'unset' | 'auto-apply' | 'review-queue';

/** Lifecycle of one item's audit result row. */
export type ClosetAuditStatus = 'pending' | 'approved' | 'rejected' | 'applied' | 'skipped';

// ── Per-group vocabularies ─────────────────────────────────────────────────────
// Closed vocabularies per garment group. A suggestion whose value is not in
// its group's list is dropped by sanitizeAuditSuggestion — the vision model
// can invent a plausible-looking value for the wrong group (e.g. a 'collar'
// on boots), and the audit must never store it.

const FOOTWEAR_SUBTYPES: readonly ClosetItemStructuredSubtype[] = [
  'chelsea', 'chukka', 'desert', 'loafer', 'oxford', 'derby', 'monk-strap', 'sneaker', 'boot', 'sandal', 'slipper',
];
const OUTERWEAR_SUBTYPES: readonly ClosetItemStructuredSubtype[] = [
  'overcoat', 'trench', 'bomber', 'field-jacket', 'parka', 'puffer', 'peacoat', 'raincoat',
  'denim-jacket', 'leather-jacket', 'blazer', 'sport-coat', 'cardigan', 'overshirt',
];
const TROUSER_SUBTYPES: readonly ClosetItemStructuredSubtype[] = [
  'chino', 'cargo', 'dress-trouser', 'jean', 'jogger', 'shorts', 'corduroy',
];
const TOP_SUBTYPES: readonly ClosetItemStructuredSubtype[] = [
  'crewneck', 'turtleneck', 'v-neck', 'henley', 'polo', 'dress-shirt', 'casual-shirt', 'flannel',
];
const SUIT_SUBTYPES: readonly ClosetItemStructuredSubtype[] = ['two-piece-suit', 'three-piece-suit'];

/** Structured subtypes allowed for each garment group. */
export const STRUCTURED_SUBTYPES_BY_GROUP: Record<string, readonly ClosetItemStructuredSubtype[]> = {
  boots: FOOTWEAR_SUBTYPES,
  sneakers: FOOTWEAR_SUBTYPES,
  loafers: FOOTWEAR_SUBTYPES,
  formal_shoes: FOOTWEAR_SUBTYPES,
  coat: OUTERWEAR_SUBTYPES,
  jacket: OUTERWEAR_SUBTYPES,
  blazer: OUTERWEAR_SUBTYPES,
  cardigan: ['cardigan'],
  hoodie: ['cardigan', 'overshirt'],
  vest: ['overcoat', 'puffer'],
  trousers: TROUSER_SUBTYPES,
  denim: ['jean'],
  shorts: ['shorts'],
  shirt: TOP_SUBTYPES,
  polo: ['polo'],
  tee: ['crewneck', 'v-neck', 'henley'],
  knitwear: TOP_SUBTYPES,
  suit: SUIT_SUBTYPES,
};

/** Length applies where a hem's fall is a real discriminator — outerwear length (overcoat vs bomber) above all. */
export const LENGTH_GROUPS = new Set(['coat', 'jacket', 'blazer', 'cardigan', 'vest', 'trousers', 'denim', 'shorts', 'suit']);

/** Layering role applies to anything worn on the torso. */
export const LAYERING_ROLE_GROUPS = new Set([
  'shirt', 'polo', 'tee', 'knitwear', 'cardigan', 'hoodie', 'blazer', 'jacket', 'coat', 'vest', 'suit',
]);

/** Closure applies where fastening is a real discriminator — footwear (lace-up vs slip-on) and outerwear/trousers. */
export const CLOSURE_GROUPS = new Set([
  'boots', 'sneakers', 'loafers', 'formal_shoes', 'coat', 'jacket', 'blazer', 'trousers', 'denim', 'shorts', 'suit',
]);

/** Collar/lapel applies to tailoring, outerwear, shirts and knits. */
export const COLLAR_GROUPS = new Set(['blazer', 'coat', 'jacket', 'shirt', 'polo', 'knitwear', 'suit', 'cardigan']);

/** Which audit fields apply to this item's category/subcategory, in render order. */
export function auditFieldsForCategory(category: string, subcategory: string): AuditField[] {
  const group = extractGarmentGroup(`${category} ${subcategory}`);
  if (!group) return [...AUDIT_FIELDS];
  const fields: AuditField[] = [];
  if (STRUCTURED_SUBTYPES_BY_GROUP[group]) fields.push('structuredSubtype');
  if (LENGTH_GROUPS.has(group)) fields.push('length');
  if (LAYERING_ROLE_GROUPS.has(group)) fields.push('layeringRole');
  if (CLOSURE_GROUPS.has(group)) fields.push('closure');
  if (COLLAR_GROUPS.has(group)) fields.push('collar');
  return fields;
}

// ── Validation ───────────────────────────────────────────────────────────────

const LENGTH_VALUES: readonly ClosetItemLength[] = ['cropped', 'hip', 'mid-thigh', 'knee', 'below-knee', 'ankle', 'full-length'];
const LAYERING_ROLE_VALUES: readonly ClosetItemLayeringRole[] = ['base', 'mid', 'outer', 'standalone'];
const CLOSURE_VALUES: readonly ClosetItemClosure[] = [
  'zip', 'button', 'snap', 'lace-up', 'slip-on', 'buckle', 'elastic', 'drawstring', 'hook-and-eye', 'open', 'none',
];
const COLLAR_VALUES: readonly ClosetItemCollar[] = [
  'notch-lapel', 'peak-lapel', 'shawl-lapel', 'point-collar', 'spread-collar', 'button-down-collar',
  'crew-neck', 'v-neck', 'turtleneck', 'hood', 'stand-collar', 'mandarin-collar', 'none',
];

/** True when this value is a valid suggestion for this field on this garment group — both the group must apply AND the value must be in the closed vocabulary. */
export function isValidAuditValue(field: AuditField, value: string, category: string, subcategory: string): boolean {
  const group = extractGarmentGroup(`${category} ${subcategory}`);
  if (!group) return false;
  switch (field) {
    case 'structuredSubtype':
      return (STRUCTURED_SUBTYPES_BY_GROUP[group] ?? []).includes(value as ClosetItemStructuredSubtype);
    case 'length':
      return LENGTH_GROUPS.has(group) && (LENGTH_VALUES as readonly string[]).includes(value);
    case 'layeringRole':
      return LAYERING_ROLE_GROUPS.has(group) && (LAYERING_ROLE_VALUES as readonly string[]).includes(value);
    case 'closure':
      return CLOSURE_GROUPS.has(group) && (CLOSURE_VALUES as readonly string[]).includes(value);
    case 'collar':
      return COLLAR_GROUPS.has(group) && (COLLAR_VALUES as readonly string[]).includes(value);
  }
}

/**
 * Drops every invalid or inapplicable value from a vision suggestion,
 * returning only the fields safe to store. Takes RAW strings (the vision
 * response is untrusted input — its values are plain strings, not the
 * closed union types) and validates each one; a suggestion with nothing
 * left is an empty (all-null) suggestion — the item keeps its previous
 * values and the result row records that nothing was applicable.
 */
export function sanitizeAuditSuggestion(
  suggestion: Partial<Record<AuditField, string | null>>,
  category: string,
  subcategory: string,
): AuditSuggestion {
  const clean: AuditSuggestion = {
    length: null,
    structuredSubtype: null,
    layeringRole: null,
    closure: null,
    collar: null,
  };
  for (const field of AUDIT_FIELDS) {
    const value = suggestion[field];
    if (value == null) continue;
    if (isValidAuditValue(field, value, category, subcategory)) {
      // Safe: isValidAuditValue just proved this value is in the field's
      // closed vocabulary, so it narrows to the field's union type.
      (clean as Record<AuditField, string | null>)[field] = value;
    }
  }
  return clean;
}

/** True when the suggestion carries at least one storable field. */
export function hasAuditableFields(suggestion: AuditSuggestion): boolean {
  return AUDIT_FIELDS.some((field) => suggestion[field] != null);
}

/** Which of the five fields the suggestion actually fills (for the review queue's summary line). */
export function filledAuditFields(suggestion: AuditSuggestion): AuditField[] {
  return AUDIT_FIELDS.filter((field) => suggestion[field] != null);
}
