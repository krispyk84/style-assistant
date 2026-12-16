/**
 * Closet matching engine — orchestrator.
 *
 * Architecture: deterministic weighted metadata scorer.
 * Accepts a structured OutfitPiece (with category/color/formality/material metadata)
 * and scores every candidate ClosetItem across multiple dimensions.
 *
 * Scoring order of precedence (strongest → weakest):
 *   1. Category  — hard gate; unrelated categories score zero
 *   2. Subcategory fuzzy — token set similarity on item.subcategory vs piece description
 *   3. Color family — structured colorFamily beats text inference
 *   4. Material — keyword groups + fuzzy text
 *   5. Formality — tier-distance scoring with adjacency bonus
 *   6. Silhouette — item.silhouette vs piece description keywords
 *   7. Title fuzzy — Jaccard token similarity as a tie-breaker
 *   8. Fit status — personal fit penalty for ill-fitting items
 *
 * Fuzzy matching: Jaccard token similarity (≈ RapidFuzz token_set_ratio).
 * Used only for subcategory, material, and title — as supporting signals,
 * never to overpower category logic.
 */

import type { ClosetItem } from '@/types/closet';
import type { OutfitPiece } from '@/types/look-request';
import { normalizePiece, OUTFIT_TO_CLOSET_CATEGORY_MAP } from '@/types/look-request';
import { W, DEFAULT_SENSITIVITY, MATCH_SCORE_MAX } from './closet-match-weights';
import {
  extractGarmentGroup,
  getItemGarmentGroup,
  isRelatedGroup,
  scoreCategory,
  scoreSubcategory,
  scoreColor,
  scoreMaterial,
  scoreFormality,
  scoreSilhouette,
  scoreFuzzyTitle,
  scoreFitPenalty,
  type MatchDimensions,
} from './closet-match-scoring';

export { MATCH_SCORE_MAX };
export type { MatchDimensions, MatchScore } from './closet-match-scoring';

/**
 * Gate-based match tier — NOT a score band. A pair can score 119/130
 * (~92%) and still be the wrong garment (brown suede chukka → brown suede
 * Chelsea), so no pure score band may label it "Exact". The tier is
 * decided by gates on the score dimensions:
 * - exact: same category (70 structured / 55 inferred) + colour agreement
 *   (colour dimension > 0) + no subtype/silhouette conflict (both >= 0).
 * - close: same category, colour not conflicting (>= 0), no
 *   subtype/silhouette conflict — but not exact.
 * - alternative: related category (30), or same category with a
 *   colour/subtype/silhouette conflict, or an unknown category (5) — a
 *   real candidate, explicitly labelled as an alternative, never as an
 *   exact or close match.
 * - null: the local scorer rejects the pair (category 0 — guard or
 *   unrelated categories), so no tier is claimed.
 */
export type MatchTier = 'exact' | 'close' | 'alternative';

export function tierForMatch(score: { total: number; dimensions: MatchDimensions }): MatchTier | null {
  const d = score.dimensions;
  if (d.category === 0) return null;

  const categoryExact = d.category === W.CATEGORY_STRUCTURED || d.category === W.CATEGORY_INFERRED;
  const noConflict = d.subcategory >= 0 && d.silhouette >= 0;

  if (categoryExact && d.color > 0 && noConflict) return 'exact';
  if (categoryExact && d.color >= 0 && noConflict) return 'close';
  // Related category, same category with a conflict, or an unknown
  // category that still passed the threshold on other signals — a real
  // candidate, labelled as an alternative.
  return 'alternative';
}

/** The tier for a piece→item pair, from the local scorer's dimensions. */
export function matchTierFor(piece: OutfitPiece, item: ClosetItem): MatchTier | null {
  return tierForMatch(scoreClosetMatch(piece, item));
}

// ── Public API ─────────────────────────────────────────────────────────────────

/**
 * Maps a match-sensitivity setting (0–100) to the minimum raw score a match
 * must reach: sensitivity 0 → 50% of max, sensitivity 100 → 80% (linear).
 * When no sensitivity is given, the default (50) governs — so every screen
 * that does not pass a live setting still agrees on one threshold (85),
 * instead of some screens using the legacy raw floor (50) and others the
 * sensitivity-50 value.
 */
export function thresholdForSensitivity(sensitivity?: number): number {
  const s = sensitivity ?? DEFAULT_SENSITIVITY;
  return Math.round((0.50 + (s / 100) * 0.30) * MATCH_SCORE_MAX);
}

/**
 * Scores a single OutfitPiece against a single ClosetItem.
 * Returns a MatchScore with per-dimension breakdown for explainability.
 */
export function scoreClosetMatch(piece: OutfitPiece, item: ClosetItem) {
  const reasons: string[] = [];

  const cat = scoreCategory(piece, item);
  reasons.push(...cat.reasons);

  // Hard category mismatch — short-circuit, no point scoring other dimensions
  if (cat.score === 0) {
    return {
      total: 0,
      passesThreshold: false,
      confidencePercent: 0,
      dimensions: { category: 0, subcategory: 0, color: 0, material: 0, formality: 0, silhouette: 0, fuzzyTitle: 0, fitPenalty: 0 },
      reasons,
    };
  }

  const sub  = scoreSubcategory(piece, item);
  const col  = scoreColor(piece, item);
  const mat  = scoreMaterial(piece, item);
  const form = scoreFormality(piece, item);
  const sil  = scoreSilhouette(piece, item);
  const tit  = scoreFuzzyTitle(piece, item);
  const fit  = scoreFitPenalty(item);

  reasons.push(...sub.reasons, ...col.reasons, ...mat.reasons, ...form.reasons, ...sil.reasons, ...tit.reasons, ...fit.reasons);

  const dimensions = {
    category:    cat.score,
    subcategory: sub.score,
    color:       col.score,
    material:    mat.score,
    formality:   form.score,
    silhouette:  sil.score,
    fuzzyTitle:  tit.score,
    fitPenalty:  fit.score,
  };

  const total = Object.values(dimensions).reduce((sum, v) => sum + v, 0);
  const confidencePercent = Math.round(Math.min(100, Math.max(0, Math.max(0, total) / MATCH_SCORE_MAX * 100)));

  return { total, passesThreshold: total >= thresholdForSensitivity(), confidencePercent, dimensions, reasons };
}

/**
 * Finds the best-matching ClosetItem for an outfit piece recommendation,
 * with its gate-based tier.
 *
 * Accepts OutfitPiece (structured) or string (legacy fallback).
 * Returns null if no item meets the confidence threshold.
 */
export function findBestClosetMatchWithTier(
  pieceOrString: OutfitPiece | string,
  items: ClosetItem[],
  excludeIds?: ReadonlySet<string>,
  /** 0–100; maps to min-confidence threshold: 0=50%, 100=80% (linear). Default: the sensitivity-50 value (85 raw). */
  sensitivity?: number,
): { item: ClosetItem; tier: MatchTier | null } | null {
  const piece = typeof pieceOrString === 'string' ? normalizePiece(pieceOrString) : pieceOrString;
  const candidates = excludeIds?.size ? items.filter((i) => !excludeIds.has(i.id)) : items;
  if (!candidates.length || !piece.display_name.trim()) return null;

  const threshold = thresholdForSensitivity(sensitivity);

  let bestItem: ClosetItem | null = null;
  let bestResult: ReturnType<typeof scoreClosetMatch> | null = null;
  // Project Rotation Package 7A.4 — a second, qualifying candidate tied
  // with the winner at the SAME total score. Two genuinely different
  // closet items (e.g. two identical navy crew-neck sweaters bought as a
  // pair) can score identically; picking one as "exact" with no signal
  // that a second, equally-valid candidate exists would be false
  // confidence, not a real identification.
  let tiedWithBest = false;

  for (const item of candidates) {
    const result = scoreClosetMatch(piece, item);
    if (result.total < threshold) continue;
    if (!bestResult || result.total > bestResult.total) {
      bestResult = result;
      bestItem = item;
      tiedWithBest = false;
    } else if (result.total === bestResult.total) {
      tiedWithBest = true;
    }
  }

  if (!bestItem || !bestResult) return null;
  // A genuine tie is never confident enough to call "exact"/"close" — it's
  // a real candidate, but an ambiguous one between two or more owned
  // items, so it's labelled "alternative" regardless of what the gates
  // alone would have said. Downstream (e.g. isFastPathEligible), this
  // correctly routes to the checklist rather than an unsafe one-tap.
  const tier = tiedWithBest ? 'alternative' : tierForMatch(bestResult);
  return { item: bestItem, tier };
}

/**
 * Finds the best-matching ClosetItem for an outfit piece recommendation.
 * Thin wrapper over findBestClosetMatchWithTier — callers that only need
 * the item (and no tier) use this.
 */
export function findBestClosetMatch(
  pieceOrString: OutfitPiece | string,
  items: ClosetItem[],
  excludeIds?: ReadonlySet<string>,
  /** 0–100; maps to min-confidence threshold: 0=50%, 100=80% (linear). Default: the sensitivity-50 value (85 raw). */
  sensitivity?: number,
): ClosetItem | null {
  return findBestClosetMatchWithTier(pieceOrString, items, excludeIds, sensitivity)?.item ?? null;
}

/**
 * Returns the match confidence (0–100) between an outfit piece and a closet item.
 * Convenience wrapper around scoreClosetMatch for callers that only need the percentage.
 */
export function getMatchConfidencePercent(piece: OutfitPiece | string, item: ClosetItem): number {
  const normalized = typeof piece === 'string' ? normalizePiece(piece) : piece;
  return scoreClosetMatch(normalized, item).confidencePercent;
}

/**
 * Validates that a closet item is categorically compatible with a suggestion.
 * Used to sanity-check entries that may have been stored from older matching runs.
 */
export function isClosetMatchValid(
  suggestionOrPiece: string | OutfitPiece,
  item: ClosetItem,
): boolean {
  const piece =
    typeof suggestionOrPiece === 'string' ? normalizePiece(suggestionOrPiece) : suggestionOrPiece;

  // Structured path: check OUTFIT_TO_CLOSET_CATEGORY_MAP
  if (piece.metadata?.category) {
    const compatible = OUTFIT_TO_CLOSET_CATEGORY_MAP[piece.metadata.category];
    if (compatible) return compatible.includes(item.category);
    // Unknown category — allow (can't disprove)
    return true;
  }

  // Text inference path
  const suggGroup = extractGarmentGroup(piece.display_name.replace(/\(.*?\)/g, '').trim());
  const itemGroup = getItemGarmentGroup(item);
  if (!suggGroup || !itemGroup) return true;
  if (suggGroup === itemGroup) return true;
  if (isRelatedGroup(suggGroup, itemGroup)) return true;
  return false;
}
