// Ported from backend/src/modules/closet/closet-prompt-builders.ts during
// the local-first migration. The two type imports that file had from
// closet.validation.ts (a backend-only zod file) are replaced with local,
// minimal structural types below -- callers' real, richer objects satisfy
// these structurally without needing the actual validation schema.

import { buildMatchingVocabulary } from './closet-matching-vocabulary.js';
import { sensitivityTier, buildSensitivityInstructions } from './closet-sensitivity-rules.js';

type AnalyzeItemInput = {
  description?: string;
};

type MatchCandidateItem = {
  id: string;
  title: string;
  category: string;
  brand?: string;
  colorFamily?: string;
  material?: string;
  formality?: string;
  lensShape?: string;
};

type MatchSuggestionInput = {
  display_name: string;
  category?: string;
  color?: string;
};

// ── analyzeItem prompt vocabulary (static — defined once at module scope) ──────

// Exported (not just module-private) so lib/product-import-ai/'s product-URL
// import prompt can reuse the exact same vocabulary -- keeping the two
// autofill paths (photo analysis here, product-page analysis there)
// returning consistent category/formality/silhouette/etc. strings.
export const ANALYZE_CATEGORY_LIST = 'Suit, Blazer, Sports Jacket, Jacket, Overshirt, Vest, Coat, Shirt, Polo, Knitwear, Cardigan, Hoodie, Trousers, Denim, Shorts, Shoes, Sneakers, Loafers, Boots, Belt, Bag, Watch, Scarf, Hat, Tie, Socks, Sunglasses, Clothing';
const ANALYZE_LENS_SHAPE_OPTIONS = 'aviator, wayfarer, round, square, cat_eye, oversized, shield, wraparound';
const ANALYZE_FRAME_COLOR_OPTIONS = 'black, tortoise, gold, silver, clear, brown, navy, white, pink, green, red';
export const ANALYZE_FORMALITY_OPTIONS = 'Casual, Smart Casual, Refined Casual, Formal';
export const ANALYZE_SILHOUETTE_OPTIONS = 'slim, straight, relaxed, oversized, cropped';
export const ANALYZE_COLOR_FAMILY_OPTIONS = 'white, stone, grey, black, navy, blue, brown, olive, green, burgundy, red, pink, yellow, purple, rust, camel';
export const ANALYZE_WEIGHT_OPTIONS = 'Lightweight, Midweight, Heavyweight';
export const ANALYZE_PATTERN_OPTIONS = 'Solid, Stripe, Check, Plaid, Print, Texture, Other';

export const ANALYZE_INSTRUCTIONS = 'You are a fashion expert cataloguing a wardrobe. Identify garments and accessories accurately. Return all metadata you can confidently determine from the image. Only return a brand if you can see it clearly — from logos, embroidery, labels, or printed text. Never guess a brand. For sunglasses, populate lensShape and frameColor instead of silhouette/weight/pattern.';

type AnalyzeContentBlock =
  | { type: 'input_image'; image_url: string; detail?: 'high' }
  | { type: 'input_text'; text: string };

export function buildAnalyzeUserContent(
  payload: AnalyzeItemInput,
  resolvedDataUrl: string | null,
): AnalyzeContentBlock[] {
  const userContent: AnalyzeContentBlock[] = [];

  if (resolvedDataUrl) {
    userContent.push({ type: 'input_image', image_url: resolvedDataUrl, detail: 'high' });
  }

  userContent.push({
    type: 'input_text',
    text: resolvedDataUrl
      ? `Identify this garment or accessory and return structured metadata. Categories: ${ANALYZE_CATEGORY_LIST}. Formality: ${ANALYZE_FORMALITY_OPTIONS}. Silhouette: ${ANALYZE_SILHOUETTE_OPTIONS}. ColorFamily: ${ANALYZE_COLOR_FAMILY_OPTIONS}. Weight: ${ANALYZE_WEIGHT_OPTIONS}. Pattern: ${ANALYZE_PATTERN_OPTIONS}. For sunglasses only — LensShape: ${ANALYZE_LENS_SHAPE_OPTIONS}. FrameColor: ${ANALYZE_FRAME_COLOR_OPTIONS}. Return all fields — use empty string for brand if not detectable. Omit fields that cannot be determined from the image.`
      : `Identify this garment or accessory from the description: "${payload.description ?? ''}". Return structured metadata including title, category, and any detectable metadata fields. Brand: empty string if not apparent.`,
  });

  return userContent;
}

export function buildAnalyzeJsonSchema() {
  return {
    name: 'closet_item_analysis',
    description: 'Identifies a garment and returns structured wardrobe metadata',
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        title:        { type: 'string', description: 'Concise product-style title, e.g. "Chocolate Brown Corduroy Blazer"' },
        category:     { type: 'string', description: `Single category name from: ${ANALYZE_CATEGORY_LIST}` },
        brand:        { type: 'string', description: 'Brand name if clearly identifiable from logos, tags, or visible text; empty string if not detectable' },
        subcategory:  { anyOf: [{ type: 'string' }, { type: 'null' }], description: 'More specific sub-type, e.g. "Slim Chino", "Chelsea Boot", "Crewneck Sweater". Null if not determinable.' },
        primaryColor: { anyOf: [{ type: 'string' }, { type: 'null' }], description: 'Primary color name, e.g. "Navy", "Chocolate Brown", "Stone". Null if not determinable.' },
        colorFamily:  { anyOf: [{ type: 'string' }, { type: 'null' }], description: `Broad color family for matching: ${ANALYZE_COLOR_FAMILY_OPTIONS}. Null if not determinable.` },
        material:     { anyOf: [{ type: 'string' }, { type: 'null' }], description: 'Primary fabric or material, e.g. "Wool", "Cotton", "Denim", "Cashmere". Null if not determinable.' },
        formality:    { anyOf: [{ type: 'string' }, { type: 'null' }], description: `Formality level: ${ANALYZE_FORMALITY_OPTIONS}. Null if not determinable.` },
        silhouette:   { anyOf: [{ type: 'string' }, { type: 'null' }], description: `Garment's design cut: ${ANALYZE_SILHOUETTE_OPTIONS}. Null if not determinable.` },
        weight:       { anyOf: [{ type: 'string' }, { type: 'null' }], description: `Fabric weight: ${ANALYZE_WEIGHT_OPTIONS}. Null if not determinable.` },
        pattern:      { anyOf: [{ type: 'string' }, { type: 'null' }], description: `Surface pattern: ${ANALYZE_PATTERN_OPTIONS}. Null if not determinable.` },
        lensShape:    { anyOf: [{ type: 'string' }, { type: 'null' }], description: `Sunglasses only — lens shape from: ${ANALYZE_LENS_SHAPE_OPTIONS}. Null if item is not sunglasses. Return closest match, not null, if shape is ambiguous.` },
        frameColor:   { anyOf: [{ type: 'string' }, { type: 'null' }], description: `Sunglasses only — frame color from: ${ANALYZE_FRAME_COLOR_OPTIONS}. Null if item is not sunglasses.` },
      },
      required: ['title', 'category', 'brand', 'subcategory', 'primaryColor', 'colorFamily', 'material', 'formality', 'silhouette', 'weight', 'pattern', 'lensShape', 'frameColor'],
    },
  };
}

export function buildMatchJsonSchema() {
  return {
    name: 'closet_match_result',
    description: 'Matches outfit suggestions to the user\'s owned closet items',
    schema: {
      type: 'object',
      properties: {
        matches: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              suggestionIndex: { type: 'number', description: 'Index of the suggestion (0-based)' },
              matchedItemId: { type: ['string', 'null'], description: 'The id of the best matching closet item, or null if no suitable match exists' },
            },
            required: ['suggestionIndex', 'matchedItemId'],
            additionalProperties: false,
          },
        },
      },
      required: ['matches'],
      additionalProperties: false,
    },
  };
}

export function buildMatchUserContent(
  itemsForLlm: MatchCandidateItem[],
  suggestions: MatchSuggestionInput[],
  candidatesPerSuggestion: MatchCandidateItem[][],
): Array<{ type: 'input_text'; text: string }> {
  const itemList = itemsForLlm
    .map((item) => {
      let line = `  - id: "${item.id}", title: "${item.title}", category: "${item.category}"`;
      if (item.brand) line += `, brand: "${item.brand}"`;
      if (item.colorFamily) line += `, colorFamily: "${item.colorFamily}"`;
      if (item.material) line += `, material: "${item.material}"`;
      if (item.formality) line += `, formality: "${item.formality}"`;
      if (item.lensShape) line += `, lensShape: "${item.lensShape}"`;
      return line;
    })
    .join('\n');

  const suggestionList = suggestions
    .map((s, i) => {
      const meta = s.category
        ? ` [category: ${s.category}${s.color ? `; color: ${s.color}` : ''}]`
        : '';
      const eligibleIds = candidatesPerSuggestion[i]!.map((c) => c.id);
      const eligibleNote = s.category
        ? ` [eligible item ids: ${eligibleIds.length ? eligibleIds.join(', ') : 'none — return null'}]`
        : '';
      return `  ${i}: "${s.display_name}"${meta}${eligibleNote}`;
    })
    .join('\n');

  return [
    {
      type: 'input_text',
      text: `OUTFIT SUGGESTIONS (by index):\n${suggestionList}\n\nUSER'S CLOSET ITEMS (pre-filtered to eligible categories):\n${itemList}\n\nReturn one match entry per suggestion index (0 through ${suggestions.length - 1}). Respect the [eligible item ids] constraint strictly — if a suggestion's eligible list is empty, return null for it.`,
    },
  ];
}

export function buildMatchInstructions(sensitivity: number | undefined): string {
  const matchingVocabulary = buildMatchingVocabulary();
  const tier = sensitivityTier(sensitivity ?? 50);
  const colorInstructions = buildSensitivityInstructions(tier);

  return `You are a wardrobe matching assistant. For each outfit suggestion, follow these steps in exact order.

IMPORTANT: Each suggestion may include a [category: X] annotation and an [eligible item ids: ...] list. When these are present, you MUST only consider items in the eligible list — this is the pre-filtered set of items in the correct category. If the eligible list says "none — return null", return null immediately without considering any other items.

${matchingVocabulary}

━━━ STEP 1 — CATEGORY GATE (hard, no exceptions) ━━━
If the suggestion has [eligible item ids: ...]: use ONLY those items. Do not consider items outside this list.
If the suggestion has no [category:] annotation: identify the category from text using the CATEGORY GROUPS above.
If ZERO items pass this gate → return null immediately.

━━━ STEP 2 — COLOR GATE ━━━
Use the [color: X] annotation if present, otherwise extract color from the suggestion text.
Find the COLOR FAMILY for that color.
For each candidate item: if it has a [colorFamily: X] field, use that directly as its color family (authoritative — do not infer from title). Otherwise, extract color from the item's title.
Keep only same-category candidates whose color family matches.
Items with no detectable color (no colorFamily field and no color in title) are neutral candidates (they pass this gate).

If the suggestion has NO detectable color → skip the color gate.
If every same-category candidate fails the color gate → return null.

${colorInstructions}

━━━ STEP 3 — SELECT BEST ━━━
Among items that passed both gates, pick the single best match:
  - prefer the closest garment sub-type
  - then prefer the closest color within the family
Return that item's id.`;
}

// ── Wardrobe audit prompt (Item 2 P1) ─────────────────────────────────────────
// One vision call per item, filling ONLY the five structural audit fields
// (length, structured subtype, layering role, closure, collar). The
// vocabularies below are the closed lists from types/closet.ts — the model
// must pick from them or return null. The audit never re-describes the
// item and never touches title/category; those are already recorded.

export const AUDIT_PROMPT_VERSION = 'audit-v1';

export const AUDIT_LENGTH_OPTIONS = 'cropped, hip, mid-thigh, knee, below-knee, ankle, full-length';
export const AUDIT_SUBTYPE_OPTIONS =
  'chelsea, chukka, desert, loafer, oxford, derby, monk-strap, sneaker, boot, sandal, slipper, ' +
  'overcoat, trench, bomber, field-jacket, parka, puffer, peacoat, raincoat, denim-jacket, leather-jacket, blazer, sport-coat, cardigan, overshirt, ' +
  'chino, cargo, dress-trouser, jean, jogger, shorts, corduroy, ' +
  'crewneck, turtleneck, v-neck, henley, polo, dress-shirt, casual-shirt, flannel, two-piece-suit, three-piece-suit';
export const AUDIT_LAYERING_ROLE_OPTIONS = 'base, mid, outer, standalone';
export const AUDIT_CLOSURE_OPTIONS = 'zip, button, snap, lace-up, slip-on, buckle, elastic, drawstring, hook-and-eye, open, none';
export const AUDIT_COLLAR_OPTIONS =
  'notch-lapel, peak-lapel, shawl-lapel, point-collar, spread-collar, button-down-collar, crew-neck, v-neck, turtleneck, hood, stand-collar, mandarin-collar, none';

export const AUDIT_INSTRUCTIONS =
  'You are a fashion expert auditing one wardrobe item for a matching engine. ' +
  'Look at the photo and determine ONLY the five structural attributes below, using ONLY the listed values — never invent a value. ' +
  'Return null for any attribute you cannot determine confidently from the photo. ' +
  'Do not re-describe the item, do not guess a brand, and do not change its title or category — those are already recorded. ' +
  "Length is the hem's fall (a knee-length overcoat vs a hip-length bomber is a real difference). " +
  'Structured subtype is the garment\'s specific construction within its group (a Chelsea boot is slip-on with elastic sides; a chukka or desert boot laces up; an overcoat falls to the knee; a bomber ends at the hip). ' +
  'Layering role is which layer of an outfit the piece plays. ' +
  'Closure is how the garment fastens. ' +
  'Collar is the collar or lapel construction. ' +
  'Confidence is your 0–100 confidence in the suggestion as a whole.';

export function buildAuditJsonSchema() {
  return {
    name: 'closet_item_audit',
    description: 'Audits one wardrobe item, returning five structural attributes from a closed vocabulary',
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        length: { anyOf: [{ type: 'string' }, { type: 'null' }], description: `Hem fall: ${AUDIT_LENGTH_OPTIONS}. Null if not determinable or not applicable.` },
        structuredSubtype: { anyOf: [{ type: 'string' }, { type: 'null' }], description: `Specific construction within its group: ${AUDIT_SUBTYPE_OPTIONS}. Null if not determinable.` },
        layeringRole: { anyOf: [{ type: 'string' }, { type: 'null' }], description: `Layer of an outfit the piece plays: ${AUDIT_LAYERING_ROLE_OPTIONS}. Null if not determinable or not applicable.` },
        closure: { anyOf: [{ type: 'string' }, { type: 'null' }], description: `How the garment fastens: ${AUDIT_CLOSURE_OPTIONS}. Null if not determinable or not applicable.` },
        collar: { anyOf: [{ type: 'string' }, { type: 'null' }], description: `Collar or lapel construction: ${AUDIT_COLLAR_OPTIONS}. Null if not determinable or not applicable.` },
        confidence: { type: 'integer', description: '0–100 confidence in the suggestion as a whole.' },
      },
      required: ['length', 'structuredSubtype', 'layeringRole', 'closure', 'collar', 'confidence'],
    },
  };
}

export function buildAuditUserContent(
  input: { title: string; category: string; subcategory?: string | null },
  resolvedDataUrl: string,
): AnalyzeContentBlock[] {
  return [
    { type: 'input_image', image_url: resolvedDataUrl, detail: 'high' },
    {
      type: 'input_text',
      text:
        `Audit this item — recorded title: "${input.title}", category: "${input.category}"` +
        (input.subcategory ? `, subcategory: "${input.subcategory}"` : '') +
        `. Length: ${AUDIT_LENGTH_OPTIONS}. Structured subtype: ${AUDIT_SUBTYPE_OPTIONS}. ` +
        `Layering role: ${AUDIT_LAYERING_ROLE_OPTIONS}. Closure: ${AUDIT_CLOSURE_OPTIONS}. Collar: ${AUDIT_COLLAR_OPTIONS}. ` +
        `Return null for any attribute that does not apply to this garment or cannot be determined from the photo.`,
    },
  ];
}
