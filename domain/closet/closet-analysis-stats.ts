// ── Wardrobe intelligence: one shared local statistics projection (WP1b) ──────
// One function computes every deterministic number the analysis needs — the
// score, the five breakdown dimensions, the deficient/excess callouts, and
// the compact inventory projection the AI interpretation reads. One
// projection, one deterministic score engine, one cached AI interpretation:
// no second analytics architecture. The AI interpretation receives this
// projection (plus the compact item index) as read-only context — it never
// re-scores and never modifies the score.
//
// The input type is structural (not lib/db's ClosetItemRow) so domain stays
// free of the DB layer; a ClosetItemRow satisfies it as-is.

import { scoreEssentialsCoverage } from '../wardrobe-score/essentials-coverage.js';
import { scoreVersatilityFunctionality } from '../wardrobe-score/versatility-functionality.js';
import type { EssentialsCoverageScore, VersatilityFunctionalityScore } from '../wardrobe-score/wardrobe-score.types.js';
import type { ScoringConfig } from '../wardrobe-score/scoring-config.schemas.js';
import { resolveGarmentGroup, SLOT_GROUPS } from './closet-taxonomy.js';
import { ANALYSIS_EXCLUDED_CATEGORIES } from './closet-analysis-hash.js';

export type ClosetAnalysisItem = {
  /** Optional: when present (ClosetItemRow has one) it flows into the scoring engine's match results; otherwise the title stands in. */
  id?: string;
  title: string;
  category: string;
  subcategory?: string | null;
  brand?: string | null;
  primaryColor?: string | null;
  colorFamily?: string | null;
  material?: string | null;
  formality?: string | null;
  silhouette?: string | null;
  season?: string | null;
  pattern?: string | null;
  weight?: string | null;
  fitStatus?: string | null;
  timesAnchored?: number;
  matchCount?: number;
  /** When the item was saved (ClosetItemRow.savedAt) — orders least-used, oldest first. */
  savedAt?: Date | string | null;
};

export type ClosetStats = {
  itemCount: number;
  eligibleItemCount: number;
  categoryCounts: Record<string, number>;
  colorFamilyCounts: Record<string, number>;
  /** Season coverage: an 'All Season' item counts toward all four seasons. */
  seasonCounts: { spring: number; summer: number; autumn: number; winter: number; unclassified: number };
  /** Formality-band counts, from the same occasion classifier the versatility scorer uses. */
  formalityCounts: { casual: number; smartCasual: number; business: number; formal: number };
  /** Layering slots (secondaryTop / thermalLayer / outerwear): which have at least one piece, and how many layering pieces exist. */
  layering: { secondaryTop: number; thermalLayer: number; outerwear: number; totalItems: number };
  essentials: EssentialsCoverageScore;
  versatility: VersatilityFunctionalityScore;
  totalAnchored: number;
  totalMatched: number;
  /** Most-worn pieces by anchor count — the reliable wear history the interpretation may cite. */
  mostAnchored: { title: string; category: string; timesAnchored: number }[];
  /**
   * Least-used pieces — never anchored and never matched, oldest saved first.
   * A proxy for underuse, not wear data: Vesture tracks outfit anchors, not
   * wears, so the UI must say so rather than present these as "never worn".
   */
  leastUsed: { title: string; category: string; savedAt: string | null }[];
};

/**
 * The slim composition shape the Wardrobe intelligence destination renders —
 * the deterministic inventory numbers, without the scoring-engine detail
 * (essentials/versatility), which the Wardrobe Score result already carries.
 * Built from the one shared stats projection, so the destination never
 * computes a second set of numbers.
 */
export type ClosetComposition = {
  itemCount: number;
  eligibleItemCount: number;
  categoryCounts: Record<string, number>;
  colorFamilyCounts: Record<string, number>;
  seasonCounts: { spring: number; summer: number; autumn: number; winter: number; unclassified: number };
  formalityCounts: { casual: number; smartCasual: number; business: number; formal: number };
  layering: { secondaryTop: number; thermalLayer: number; outerwear: number; totalItems: number };
  mostAnchored: ClosetStats['mostAnchored'];
  leastUsed: ClosetStats['leastUsed'];
};

/** Picks the composition the destination renders out of the shared stats projection. */
export function buildClosetComposition(stats: ClosetStats): ClosetComposition {
  return {
    itemCount: stats.itemCount,
    eligibleItemCount: stats.eligibleItemCount,
    categoryCounts: stats.categoryCounts,
    colorFamilyCounts: stats.colorFamilyCounts,
    seasonCounts: stats.seasonCounts,
    formalityCounts: stats.formalityCounts,
    layering: stats.layering,
    mostAnchored: stats.mostAnchored,
    leastUsed: stats.leastUsed,
  };
}

/** The five deterministic breakdown dimensions (0–10 integers, matching the old LLM sub-score scale the modal renders). */
export type AnalysisBreakdown = {
  formality_range: number;
  color_versatility: number;
  seasonal_coverage: number;
  layering_options: number;
  occasion_coverage: number;
};

const LAYERING_SLOTS = ['secondaryTop', 'thermalLayer', 'outerwear'] as const;

export function computeClosetStats(items: ClosetAnalysisItem[], config: ScoringConfig): ClosetStats {
  const scoringItems = items.map((item) => ({
    id: item.id ?? item.title,
    title: item.title,
    category: item.category,
    subcategory: item.subcategory ?? null,
    brand: item.brand ?? null,
    primaryColor: item.primaryColor ?? null,
    colorFamily: item.colorFamily ?? null,
    material: item.material ?? null,
    formality: item.formality ?? null,
    silhouette: item.silhouette ?? null,
    pattern: item.pattern ?? null,
    weight: item.weight ?? null,
  }));

  const essentials = scoreEssentialsCoverage(scoringItems, config);
  const versatility = scoreVersatilityFunctionality(scoringItems, config);

  const categoryCounts: Record<string, number> = {};
  const colorFamilyCounts: Record<string, number> = {};
  const seasonCounts = { spring: 0, summer: 0, autumn: 0, winter: 0, unclassified: 0 };
  let eligibleItemCount = 0;
  let totalAnchored = 0;
  let totalMatched = 0;
  const layering = { secondaryTop: 0, thermalLayer: 0, outerwear: 0, totalItems: 0 };
  const layeringGroups = new Set<string>();
  for (const slot of LAYERING_SLOTS) for (const group of SLOT_GROUPS[slot]) layeringGroups.add(group);

  for (const item of items) {
    categoryCounts[item.category] = (categoryCounts[item.category] ?? 0) + 1;
    if (item.colorFamily) colorFamilyCounts[item.colorFamily] = (colorFamilyCounts[item.colorFamily] ?? 0) + 1;
    const season = (item.season ?? '').trim().toLowerCase();
    if (season === 'all season') {
      seasonCounts.spring++; seasonCounts.summer++; seasonCounts.autumn++; seasonCounts.winter++;
    } else if (season === 'spring') seasonCounts.spring++;
    else if (season === 'summer') seasonCounts.summer++;
    else if (season === 'fall' || season === 'autumn') seasonCounts.autumn++;
    else if (season === 'winter') seasonCounts.winter++;
    else seasonCounts.unclassified++;

    if (!ANALYSIS_EXCLUDED_CATEGORIES.includes(item.category)) eligibleItemCount++;
    totalAnchored += item.timesAnchored ?? 0;
    totalMatched += item.matchCount ?? 0;

    const group = resolveGarmentGroup(item);
    if (group && layeringGroups.has(group)) {
      layering.totalItems++;
      for (const slot of LAYERING_SLOTS) {
        if (SLOT_GROUPS[slot].includes(group)) layering[slot]++;
      }
    }
  }

  const mostAnchored = [...items]
    .filter((item) => (item.timesAnchored ?? 0) > 0)
    .sort((a, b) => (b.timesAnchored ?? 0) - (a.timesAnchored ?? 0) || a.title.localeCompare(b.title))
    .slice(0, 3)
    .map((item) => ({ title: item.title, category: item.category, timesAnchored: item.timesAnchored ?? 0 }));

  // Least-used: never anchored and never matched, oldest saved first (an
  // item with no saved date sorts last). Title breaks ties so the result is
  // order-independent like the rest of this projection.
  const toTime = (savedAt: Date | string | null | undefined): number | null => {
    if (!savedAt) return null;
    const t = new Date(savedAt).getTime();
    return Number.isNaN(t) ? null : t;
  };
  const leastUsed = [...items]
    .filter((item) => (item.timesAnchored ?? 0) === 0 && (item.matchCount ?? 0) === 0)
    .sort((a, b) => {
      const aTime = toTime(a.savedAt);
      const bTime = toTime(b.savedAt);
      if (aTime !== null && bTime !== null && aTime !== bTime) return aTime - bTime;
      if (aTime !== null && bTime === null) return -1;
      if (aTime === null && bTime !== null) return 1;
      return a.title.localeCompare(b.title);
    })
    .slice(0, 3)
    .map((item) => ({
      title: item.title,
      category: item.category,
      savedAt: item.savedAt ? new Date(item.savedAt).toISOString() : null,
    }));

  return {
    itemCount: items.length,
    eligibleItemCount,
    categoryCounts,
    colorFamilyCounts,
    seasonCounts,
    formalityCounts: {
      casual: versatility.occasionSpread.casualCount,
      smartCasual: versatility.occasionSpread.smartCasualCount,
      business: versatility.occasionSpread.businessCount,
      formal: versatility.occasionSpread.formalCount,
    },
    layering,
    essentials,
    versatility,
    totalAnchored,
    totalMatched,
    mostAnchored,
    leastUsed,
  };
}

/**
 * The five breakdown dimensions, each 0–10. All formulas are pure functions
 * of the shared stats projection — no LLM, no hidden state — so repeated runs
 * on unchanged inputs reproduce the same numbers.
 * - formality_range: coverage across the four formality bands (0 items → 0,
 *   1–2 → 1, 3–5 → 2, 6+ → 2.5 per band; summed and rounded).
 * - color_versatility: the existing color-distribution score, scaled 0–100 → 0–10.
 * - seasonal_coverage: 2.5 points per season covered (All Season counts for
 *   all four), rounded.
 * - layering_options: 2 points per layering slot with at least one piece
 *   (max 6) + depth bonus min(4, floor(layering pieces / 2)).
 * - occasion_coverage: the existing occasion-spread score, scaled 0–100 → 0–10.
 */
export function computeAnalysisBreakdown(stats: ClosetStats): AnalysisBreakdown {
  const bandPoints = (n: number) => (n === 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : 2.5);
  const formalityRange = Math.round(
    bandPoints(stats.formalityCounts.casual) +
    bandPoints(stats.formalityCounts.smartCasual) +
    bandPoints(stats.formalityCounts.business) +
    bandPoints(stats.formalityCounts.formal),
  );
  const seasonsCovered = ['spring', 'summer', 'autumn', 'winter'].filter(
    (s) => stats.seasonCounts[s as keyof typeof stats.seasonCounts] > 0,
  ).length;
  const seasonalCoverage = Math.round(seasonsCovered * 2.5);
  const slotsCovered = (['secondaryTop', 'thermalLayer', 'outerwear'] as const).filter(
    (slot) => stats.layering[slot] > 0,
  ).length;
  const layeringOptions = Math.min(10, slotsCovered * 2 + Math.min(4, Math.floor(stats.layering.totalItems / 2)));

  return {
    formality_range: Math.min(10, Math.max(0, formalityRange)),
    color_versatility: Math.min(10, Math.max(0, Math.round(stats.versatility.colorDistribution.score / 10))),
    seasonal_coverage: Math.min(10, Math.max(0, seasonalCoverage)),
    layering_options: Math.min(10, Math.max(0, layeringOptions)),
    occasion_coverage: Math.min(10, Math.max(0, Math.round(stats.versatility.occasionSpread.score / 10))),
  };
}

/**
 * Deficient category: the single most important missing essential — first
 * missing tier-1 essential, else tier-2, else tier-3, else ''. Deterministic:
 * the essentials master list order decides ties.
 */
export function deriveDeficientCategory(stats: ClosetStats): string {
  return stats.essentials.missingTier1[0] ?? stats.essentials.missingTier2[0] ?? stats.essentials.missingTier3[0] ?? '';
}

/**
 * Excess category: the single most numerous category, but only when it holds
 * at least a quarter of the wardrobe — below that there is no meaningful
 * overload to name. Ties break alphabetically for determinism.
 */
export function deriveExcessCategory(stats: ClosetStats): string {
  const entries = Object.entries(stats.categoryCounts);
  if (entries.length === 0 || stats.itemCount === 0) return '';
  entries.sort(([aCat, aCount], [bCat, bCount]) => bCount - aCount || aCat.localeCompare(bCat));
  const [topCategory, topCount] = entries[0]!;
  return topCount / stats.itemCount >= 0.25 ? topCategory : '';
}

/**
 * Compact item index for the AI interpretation prompt — actual garment names
 * and relevant attributes only. No ids, no photo paths, no whole database
 * records, no headshot, no unrelated profile information.
 */
export type ClosetInterpretationIndexItem = {
  name: string;
  category: string;
  subcategory: string | null;
  color_family: string | null;
  formality: string | null;
  silhouette: string | null;
  season: string | null;
  material: string | null;
  brand: string | null;
  personal_fit: string | null;
  anchor_count: number;
  match_count: number;
};

export function buildInterpretationIndex(items: ClosetAnalysisItem[]): ClosetInterpretationIndexItem[] {
  return items.map((item) => ({
    name: item.title,
    category: item.category,
    subcategory: item.subcategory ?? null,
    color_family: item.colorFamily ?? null,
    formality: item.formality ?? null,
    silhouette: item.silhouette ?? null,
    season: item.season ?? null,
    material: item.material ?? null,
    brand: item.brand || null,
    personal_fit: item.fitStatus ?? null,
    anchor_count: item.timesAnchored ?? 0,
    match_count: item.matchCount ?? 0,
  }));
}
