// ── Wardrobe intelligence: change-based analysis (WP4) ─────────────────────
// Pure helpers over the analysis response: which breakdown dimensions moved
// since the previous snapshot, and whether the methodology itself changed
// (in which case the delta is a methodology change, not a wardrobe change).
// No React Native imports — directly unit-testable, same precedent as
// lib/week-days.ts.

import type { AnalysisBreakdown } from '@/domain/closet/closet-analysis-stats';

export const DIMENSION_LABELS: { key: keyof AnalysisBreakdown; label: string }[] = [
  { key: 'formality_range', label: 'Formality range' },
  { key: 'color_versatility', label: 'Colour versatility' },
  { key: 'seasonal_coverage', label: 'Seasonal coverage' },
  { key: 'layering_options', label: 'Layering options' },
  { key: 'occasion_coverage', label: 'Occasion coverage' },
];

export type DimensionChange = {
  key: keyof AnalysisBreakdown;
  label: string;
  from: number;
  to: number;
  direction: 'up' | 'down';
};

/**
 * The breakdown dimensions that moved between the previous snapshot and the
 * current analysis, in canonical order. A null previous (first analysis)
 * has nothing to compare against, so it yields no changes.
 */
export function describeDimensionChanges(
  previous: AnalysisBreakdown | null | undefined,
  current: AnalysisBreakdown,
): DimensionChange[] {
  if (!previous) return [];
  const changes: DimensionChange[] = [];
  for (const { key, label } of DIMENSION_LABELS) {
    const from = previous[key];
    const to = current[key];
    if (from !== to) {
      changes.push({ key, label, from, to, direction: to > from ? 'up' : 'down' });
    }
  }
  return changes;
}

/**
 * True when the methodology that produced the previous score differs from
 * the current one — the score delta is then a methodology change, not a
 * wardrobe change, and the destination must say so instead of presenting
 * the move as the wardrobe improving or worsening.
 */
export function methodologyChanged(
  previousVersion: string | null | undefined,
  currentVersion: string | undefined,
): boolean {
  return previousVersion != null && currentVersion != null && previousVersion !== currentVersion;
}
