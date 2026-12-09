/**
 * Per-dimension scoring functions for the closet matching engine.
 *
 * Dependency order: fuzzy → scoring → orchestrator (closet-match.ts).
 * Three functions call into the fuzzy layer (flagged below).
 */

import type { ClosetItem } from '@/types/closet';
import type { OutfitPiece } from '@/types/look-request';
import { OUTFIT_TO_CLOSET_CATEGORY_MAP } from '@/types/look-request';
import { W } from './closet-match-weights';
import {
  GARMENT_GROUPS,
  CATEGORY_TO_GROUP,
  OUTFIT_CATEGORY_TO_GROUP,
  RELATED_GROUP_SETS,
  COLOR_FAMILIES,
  MATERIAL_GROUPS,
  FORMALITY_RANK,
  SILHOUETTE_HINTS,
} from './closet-match-taxonomy';
import { normalizeText, jaccardSimilarity } from './closet-match-fuzzy';

// ── Taxonomy helpers ───────────────────────────────────────────────────────────
// extractGarmentGroup, getItemGarmentGroup, and isRelatedGroup are also used by
// isClosetMatchValid in the orchestrator and are therefore exported.

export function extractGarmentGroup(text: string): string | null {
  const norm = normalizeText(text);
  for (const [group, keywords] of Object.entries(GARMENT_GROUPS)) {
    for (const kw of keywords) {
      if (norm.includes(kw)) return group;
    }
  }
  return null;
}

export function getItemGarmentGroup(item: ClosetItem): string | null {
  return CATEGORY_TO_GROUP[item.category] ?? extractGarmentGroup(item.title);
}

export function isRelatedGroup(a: string, b: string): boolean {
  return RELATED_GROUP_SETS.some((s) => s.has(a) && s.has(b));
}

function extractColorFamilies(text: string): Set<string> {
  const norm = normalizeText(text);
  const result = new Set<string>();
  for (const [family, keywords] of Object.entries(COLOR_FAMILIES)) {
    if (keywords.some((kw) => norm.includes(kw))) result.add(family);
  }
  return result;
}

function getMaterialGroup(text: string): string | null {
  const norm = normalizeText(text);
  for (const [group, keywords] of Object.entries(MATERIAL_GROUPS)) {
    if (keywords.some((kw) => norm.includes(kw))) return group;
  }
  return null;
}

const DRESS_SHIRT_SIGNALS = ['dress shirt', 'spread collar', 'french cuff', 'oxford shirt', 'formal shirt'];
const TEE_SIGNALS         = ['tee', 't-shirt', 'tshirt', 'long sleeve', 'long-sleeve'];

function isDressShirt(text: string): boolean {
  const n = text.toLowerCase();
  return DRESS_SHIRT_SIGNALS.some((s) => n.includes(s));
}

function isTee(text: string): boolean {
  const n = text.toLowerCase();
  return TEE_SIGNALS.some((s) => n.includes(s));
}

// "Turtleneck" and "crewneck"/"v-neck"/a zip-neck both fall into the same
// broad `knitwear` garment group (sweater, jumper, pullover, ...) — but the
// neckline materially changes the garment's appearance, the exact kind of
// mismatch an on-device report surfaced (a grey cashmere turtleneck
// recommendation matched to a striped crewneck). Same shape as the
// dress-shirt/tee guard above, just for necklines.
const TURTLENECK_SIGNALS = ['turtleneck', 'turtle neck', 'roll neck', 'rollneck', 'mock neck', 'mockneck'];
const OTHER_KNIT_NECKLINE_SIGNALS = ['crewneck', 'crew neck', 'crew-neck', 'v-neck', 'v neck', 'quarter zip', 'quarter-zip', 'half zip', 'half-zip'];

function isTurtleneck(text: string): boolean {
  const n = text.toLowerCase();
  return TURTLENECK_SIGNALS.some((s) => n.includes(s));
}

function isOtherKnitNeckline(text: string): boolean {
  const n = text.toLowerCase();
  return OTHER_KNIT_NECKLINE_SIGNALS.some((s) => n.includes(s));
}

// ── Subtype guards (Item 2 P0) ───────────────────────────────────────────────
// Same shape as the neckline guard above: a small, narrow keyword-pair check
// at the top of scoreCategory, hard-rejecting pairs whose subtype materially
// changes the garment — not a general construction-detail matcher. A guard
// only fires when BOTH sides state a subtype and they conflict; a side
// that states no subtype can never be rejected by it (there is nothing to
// contradict). Each guard is a real on-device report (Dec 9, 2026):
// chukka/desert boots matched to Chelsea boots, overcoats matched to field
// jackets / bombers / sport coats, chinos matched to cargo trousers.

// Footwear subtypes. Chukka and desert boots are one subtype (a desert boot
// IS a chukka-style boot); Chelsea, loafer, oxford/derby, and sneaker are
// each their own. A generic "boot" with no subtype word never triggers.
const FOOTWEAR_SUBTYPES: ReadonlyArray<{ key: string; signals: readonly string[] }> = [
  { key: 'chukka', signals: ['chukka', 'desert boot'] },
  { key: 'chelsea', signals: ['chelsea'] },
  { key: 'loafer', signals: ['loafer', 'penny loafer', 'moccasin', 'slip-on'] },
  { key: 'oxford', signals: ['oxford', 'derby', 'brogue', 'monk strap', 'dress shoe', 'cap-toe', 'cap toe'] },
  { key: 'sneaker', signals: ['sneaker', 'trainer', 'runner', 'canvas shoe', 'court shoe', 'plimsoll'] },
];

function footwearSubtype(text: string): string | null {
  const n = text.toLowerCase();
  for (const { key, signals } of FOOTWEAR_SUBTYPES) {
    if (signals.some((s) => n.includes(s))) return key;
  }
  return null;
}

// Outerwear subtypes. A long coat (overcoat/topcoat/trench), a tailored
// jacket (blazer/sport coat), and a casual jacket (bomber/field/chore) are
// three different garments — the {blazer, jacket, coat} related group must
// not rescue a cross-subtype match. A generic "coat"/"jacket" with no
// subtype word never triggers.
const OUTERWEAR_SUBTYPES: ReadonlyArray<{ key: string; signals: readonly string[] }> = [
  { key: 'long-coat', signals: ['overcoat', 'topcoat', 'top coat', 'trench', 'raincoat'] },
  { key: 'tailored', signals: ['blazer', 'sport coat', 'sports jacket', 'sport jacket', 'sportcoat'] },
  // 'field' matches both "field jacket" and the hyphenated "field-style
  // jacket" (the form the real Dec 9 item title uses); in a garment title
  // 'field' denotes this style.
  { key: 'casual-jacket', signals: ['bomber', 'field', 'chore coat', 'trucker', 'harrington', 'shacket', 'overshirt'] },
];

function outerwearSubtype(text: string): string | null {
  const n = text.toLowerCase();
  for (const { key, signals } of OUTERWEAR_SUBTYPES) {
    if (signals.some((s) => n.includes(s))) return key;
  }
  return null;
}

// Trouser cuts. Chino and cargo are both 'trousers' to the category gate,
// but a slim chino and a baggy cargo are not interchangeable.
const TROUSER_CUTS: ReadonlyArray<{ key: string; signals: readonly string[] }> = [
  { key: 'chino', signals: ['chino'] },
  { key: 'cargo', signals: ['cargo'] },
];

function trouserCut(text: string): string | null {
  const n = text.toLowerCase();
  for (const { key, signals } of TROUSER_CUTS) {
    if (signals.some((s) => n.includes(s))) return key;
  }
  return null;
}

// Stored colorFamily values that are coarse buckets over the fine families
// above (see COLOR_FAMILIES). A stored 'stone' may be tan, beige, or khaki;
// a stored 'grey' may be grey or charcoal. When the piece names a fine
// shade inside one of these buckets, the stored family alone cannot confirm
// or deny the colour — the item's own title text decides, and silence
// means ambiguous (0), not a mismatch.
const COARSE_FAMILY_MEMBERS: Record<string, ReadonlySet<string>> = {
  stone: new Set(['stone', 'tan', 'beige']),
  grey: new Set(['grey', 'charcoal']),
};

// ── Types ──────────────────────────────────────────────────────────────────────

export type MatchDimensions = {
  category: number;
  subcategory: number;
  color: number;
  material: number;
  formality: number;
  silhouette: number;
  fuzzyTitle: number;
  fitPenalty: number;
};

export type MatchScore = {
  total: number;
  passesThreshold: boolean;
  /** 0–100 confidence percentage derived from total / MATCH_SCORE_MAX. */
  confidencePercent: number;
  dimensions: MatchDimensions;
  /** Short reason codes — useful for logging and future tuning. */
  reasons: string[];
};

// ── Scoring functions ──────────────────────────────────────────────────────────

export function scoreCategory(piece: OutfitPiece, item: ClosetItem): { score: number; reasons: string[] } {
  // Neckline guard — checked before BOTH paths below, since a structured
  // "Knitwear" category match would otherwise return immediately without
  // ever looking at the actual garment text.
  if (
    (isTurtleneck(piece.display_name) && isOtherKnitNeckline(item.title)) ||
    (isOtherKnitNeckline(piece.display_name) && isTurtleneck(item.title))
  ) {
    return { score: 0, reasons: ['cat:neckline_guard(turtleneck≠other)'] };
  }

  // Subtype guards (Item 2 P0) — same position and shape as the neckline
  // guard: both sides must state a subtype, and the subtypes must conflict.
  // These run before the structured/related paths so a related-group rescue
  // (e.g. Outerwear → Jacket, or the {blazer, jacket, coat} set) can never
  // reinstate a pair the guards already rejected.
  const pieceFootwear = footwearSubtype(piece.display_name);
  const itemFootwear = footwearSubtype(item.title);
  if (pieceFootwear && itemFootwear && pieceFootwear !== itemFootwear) {
    return { score: 0, reasons: [`cat:footwear_guard(${pieceFootwear}≠${itemFootwear})`] };
  }
  const pieceOuterwear = outerwearSubtype(piece.display_name);
  const itemOuterwear = outerwearSubtype(item.title);
  if (pieceOuterwear && itemOuterwear && pieceOuterwear !== itemOuterwear) {
    return { score: 0, reasons: [`cat:outerwear_guard(${pieceOuterwear}≠${itemOuterwear})`] };
  }
  const pieceTrouser = trouserCut(piece.display_name);
  const itemTrouser = trouserCut(item.title);
  if (pieceTrouser && itemTrouser && pieceTrouser !== itemTrouser) {
    return { score: 0, reasons: [`cat:trouser_guard(${pieceTrouser}≠${itemTrouser})`] };
  }

  // ── Structured metadata path ───────────────────────────────────────────────
  if (piece.metadata?.category) {
    const cat = piece.metadata.category;

    // Text-veto: if the display_name text implies a group that is incompatible
    // with the metadata category, the LLM assigned a wrong category (e.g. "navy
    // tie" labelled as Belt). Trust the text over the structured field.
    const textGroup  = extractGarmentGroup(piece.display_name.replace(/\(.*?\)/g, '').trim());
    const metaGroup  = OUTFIT_CATEGORY_TO_GROUP[cat];
    if (textGroup && metaGroup && textGroup !== metaGroup && !isRelatedGroup(textGroup, metaGroup)) {
      // Fall through to the text-inference path below by pretending there is no
      // metadata category — do NOT return 0 here, a correct item could still match.
      const itemGroup = getItemGarmentGroup(item);
      if (itemGroup) {
        if (itemGroup === textGroup) {
          return { score: W.CATEGORY_INFERRED, reasons: [`cat:text_veto_inferred(${textGroup})`] };
        }
        if (isRelatedGroup(itemGroup, textGroup)) {
          return { score: W.CATEGORY_RELATED, reasons: [`cat:text_veto_related(${textGroup}↔${itemGroup})`] };
        }
        return { score: 0, reasons: [`cat:text_veto_mismatch(meta=${cat},text=${textGroup}≠${itemGroup})`] };
      }
    }

    const compatible = OUTFIT_TO_CLOSET_CATEGORY_MAP[cat];
    if (compatible?.includes(item.category)) {
      return { score: W.CATEGORY_STRUCTURED, reasons: [`cat:exact_structured(${cat}→${item.category})`] };
    }
    // Try related-group check as a fallback
    const itemGroup = getItemGarmentGroup(item);
    const pieceGroup = OUTFIT_CATEGORY_TO_GROUP[cat];
    if (itemGroup && pieceGroup) {
      if (itemGroup === pieceGroup) {
        // Same group but not in OUTFIT_TO_CLOSET_CATEGORY_MAP — treat as inferred exact
        return { score: W.CATEGORY_INFERRED, reasons: [`cat:group_match(${pieceGroup})`] };
      }
      if (isRelatedGroup(itemGroup, pieceGroup)) {
        return { score: W.CATEGORY_RELATED, reasons: [`cat:related(${pieceGroup}↔${itemGroup})`] };
      }
    }
    // Confirmed mismatch — hard fail
    return { score: 0, reasons: [`cat:mismatch_structured(${cat}≠${item.category})`] };
  }

  // ── Text inference path ────────────────────────────────────────────────────
  const suggGroup = extractGarmentGroup(piece.display_name.replace(/\(.*?\)/g, '').trim());
  const itemGroup = getItemGarmentGroup(item);

  if (suggGroup && itemGroup) {
    if (suggGroup === itemGroup) {
      // Formality guard: dress shirt suggestion ↔ tee item (or vice versa)
      if (suggGroup === 'shirt' || suggGroup === 'tee') {
        const sd = isDressShirt(piece.display_name);
        const id = isDressShirt(item.title);
        const st = isTee(piece.display_name);
        const it = isTee(item.title);
        if ((sd && it) || (st && id)) {
          return { score: 0, reasons: ['cat:formality_guard(shirt/tee)'] };
        }
      }
      return { score: W.CATEGORY_INFERRED, reasons: [`cat:exact_inferred(${suggGroup})`] };
    }
    if (isRelatedGroup(suggGroup, itemGroup)) {
      return { score: W.CATEGORY_RELATED, reasons: [`cat:related_inferred(${suggGroup}↔${itemGroup})`] };
    }
    // Hard mismatch
    return { score: 0, reasons: [`cat:mismatch_inferred(${suggGroup}≠${itemGroup})`] };
  }

  // One or both sides have no detectable group
  if (suggGroup !== itemGroup) {
    return { score: W.CATEGORY_UNKNOWN, reasons: ['cat:unknown_one_side'] };
  }
  return { score: 0, reasons: ['cat:both_unknown'] };
}

/** ⚠ Calls fuzzy layer: jaccardSimilarity */
export function scoreSubcategory(piece: OutfitPiece, item: ClosetItem): { score: number; reasons: string[] } {
  if (!item.subcategory) return { score: 0, reasons: [] };
  const sim = jaccardSimilarity(item.subcategory, piece.display_name);
  if (sim >= 0.50) return { score: W.SUBCATEGORY_HIGH, reasons: [`sub:high(${sim.toFixed(2)})`] };
  if (sim >= 0.28) return { score: W.SUBCATEGORY_MED, reasons: [`sub:med(${sim.toFixed(2)})`] };
  // Both sides state a subtype and they barely overlap — a real mismatch
  // (e.g. chinos vs cargo trousers, Jaccard 0.0), not just an absence of
  // signal. A subtype mismatch must subtract, not merely score 0, or the
  // 70 category points carry a wrong item over the threshold on colour and
  // material alone. Below 0.20 is clearly mismatched; 0.20–0.28 stays
  // neutral so partial overlaps are not punished.
  if (sim < 0.20) return { score: W.SUBCATEGORY_MISMATCH, reasons: [`sub:mismatch(${sim.toFixed(2)})`] };
  return { score: 0, reasons: [] };
}

export function scoreColor(piece: OutfitPiece, item: ClosetItem): { score: number; reasons: string[] } {
  // Piece color: use metadata.color if available, else infer from display_name
  const pieceColorText = piece.metadata?.color ?? piece.display_name;
  const pieceColorFamilies = extractColorFamilies(pieceColorText);
  if (!pieceColorFamilies.size) return { score: 0, reasons: ['color:no_piece_color'] };

  // Item color: structured colorFamily beats text inference
  if (item.colorFamily) {
    if (pieceColorFamilies.has(item.colorFamily)) {
      return { score: W.COLOR_STRUCTURED, reasons: [`color:structured_match(${item.colorFamily})`] };
    }
    // The stored family disagrees — but it may be a coarse bucket
    // ('stone'/'grey') that contains the piece's fine shade, and the
    // item's own title is more specific than its stored family. Let the
    // title decide before calling it a mismatch.
    const itemColorText = (item.primaryColor ?? '') + ' ' + item.title;
    const itemTextFamilies = extractColorFamilies(itemColorText);
    const hasTextMatch = [...pieceColorFamilies].some((f) => itemTextFamilies.has(f));
    if (hasTextMatch) {
      return { score: W.COLOR_TEXT, reasons: ['color:text_match_over_coarse_family'] };
    }
    if (itemTextFamilies.size > 0) {
      // The title names a colour, and it is a different one — a confirmed
      // mismatch (e.g. a tan piece against a title that says beige).
      return { score: -15, reasons: [`color:text_mismatch(${item.colorFamily})`] };
    }
    // The title names no colour. If the stored family is a coarse bucket
    // containing the piece's fine shade, the colour is ambiguous — score
    // 0, not a mismatch. Otherwise the stored family is specific enough
    // to confirm the mismatch.
    const coarseMembers = COARSE_FAMILY_MEMBERS[item.colorFamily];
    if (coarseMembers && [...pieceColorFamilies].some((f) => coarseMembers.has(f))) {
      return { score: 0, reasons: [`color:ambiguous_coarse_family(${item.colorFamily})`] };
    }
    return { score: -15, reasons: [`color:structured_mismatch(${item.colorFamily})`] };
  }

  // Text inference fallback
  const itemColorText = (item.primaryColor ?? '') + ' ' + item.title;
  const itemColorFamilies = extractColorFamilies(itemColorText);
  if (!itemColorFamilies.size) return { score: 0, reasons: ['color:no_item_color'] };

  const hasMatch = [...pieceColorFamilies].some((f) => itemColorFamilies.has(f));
  if (hasMatch) return { score: W.COLOR_TEXT, reasons: ['color:text_match'] };
  return { score: 0, reasons: ['color:text_mismatch'] };
}

/** ⚠ Calls fuzzy layer: jaccardSimilarity (fallback branch when no material group detected) */
export function scoreMaterial(piece: OutfitPiece, item: ClosetItem): { score: number; reasons: string[] } {
  // Item material: structured first
  const itemMaterialText = item.material ?? '';
  const pieceText = (piece.metadata as { material?: string } | null)?.material ?? piece.display_name;

  const itemGroup = getMaterialGroup(itemMaterialText) ?? getMaterialGroup(item.title);
  const pieceGroup = getMaterialGroup(pieceText);

  if (itemGroup && pieceGroup) {
    if (itemGroup === pieceGroup) {
      return { score: W.MATERIAL_EXACT, reasons: [`mat:group_match(${itemGroup})`] };
    }
    return { score: 0, reasons: ['mat:group_mismatch'] };
  }

  // No material group detected on either side — try Jaccard on raw text
  if (itemMaterialText && pieceText) {
    const sim = jaccardSimilarity(itemMaterialText, pieceText);
    if (sim >= 0.40) return { score: W.MATERIAL_FUZZY, reasons: [`mat:fuzzy(${sim.toFixed(2)})`] };
  }

  return { score: 0, reasons: [] };
}

export function scoreFormality(piece: OutfitPiece, item: ClosetItem): { score: number; reasons: string[] } {
  const pieceFormality = piece.metadata?.formality;
  const itemFormality = item.formality;
  if (!pieceFormality || !itemFormality) return { score: 0, reasons: [] };

  const pRank = FORMALITY_RANK[pieceFormality] ?? -1;
  const iRank = FORMALITY_RANK[itemFormality] ?? -1;
  if (pRank === -1 || iRank === -1) return { score: 0, reasons: [] };

  const diff = Math.abs(pRank - iRank);
  if (diff === 0) return { score: W.FORMALITY_EXACT, reasons: [`form:exact(${pieceFormality})`] };
  if (diff === 1) return { score: W.FORMALITY_ADJACENT, reasons: [`form:adjacent(diff=${diff})`] };
  return { score: W.FORMALITY_FAR, reasons: [`form:far_penalty(diff=${diff})`] };
}

export function scoreSilhouette(piece: OutfitPiece, item: ClosetItem): { score: number; reasons: string[] } {
  if (!item.silhouette) return { score: 0, reasons: [] };
  const hints = SILHOUETTE_HINTS[item.silhouette];
  if (!hints) return { score: 0, reasons: [] };
  const norm = piece.display_name.toLowerCase();
  if (hints.some((h) => norm.includes(h))) {
    return { score: W.SILHOUETTE_MATCH, reasons: [`sil:match(${item.silhouette})`] };
  }
  // The piece states a DIFFERENT silhouette than the item has (e.g. a
  // "relaxed" piece against a slim item) — a mismatch, not an absence.
  // No silhouette words in the piece at all stays neutral (0).
  const other = Object.entries(SILHOUETTE_HINTS).find(
    ([key, otherHints]) => key !== item.silhouette && otherHints.some((h) => norm.includes(h)),
  );
  if (other) {
    return { score: W.SILHOUETTE_MISMATCH, reasons: [`sil:mismatch(piece=${other[0]},item=${item.silhouette})`] };
  }
  return { score: 0, reasons: [] };
}

/** ⚠ Calls fuzzy layer: jaccardSimilarity — body is entirely fuzzy threshold checks */
export function scoreFuzzyTitle(piece: OutfitPiece, item: ClosetItem): { score: number; reasons: string[] } {
  const sim = jaccardSimilarity(piece.display_name, item.title);
  if (sim >= 0.50) return { score: W.TITLE_HIGH, reasons: [`title:high(${sim.toFixed(2)})`] };
  if (sim >= 0.30) return { score: W.TITLE_MED, reasons: [`title:med(${sim.toFixed(2)})`] };
  return { score: 0, reasons: [] };
}

export function scoreFitPenalty(item: ClosetItem): { score: number; reasons: string[] } {
  const poor = new Set(['too-tight', 'fits-large', 'needs-alteration']);
  if (item.fitStatus && poor.has(item.fitStatus)) {
    return { score: W.FITSTAT_POOR, reasons: [`fit:penalty(${item.fitStatus})`] };
  }
  if (item.fitStatus === 'tailored') {
    return { score: W.FITSTAT_TAILORED, reasons: ['fit:tailored_bonus'] };
  }
  return { score: 0, reasons: [] };
}
