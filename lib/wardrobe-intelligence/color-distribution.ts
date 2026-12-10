// ── Wardrobe intelligence: colour distribution (WP4) ────────────────────────
// Turns the composition's per-family counts into the stacked distribution
// the destination renders. Each segment keeps its family's ACTUAL garment
// colour (resolved through lib/outfit-color-swatch.ts's canonical
// color-word → hex map, the same table the sketch prompts already use) —
// the bar shows real colours, not grey placeholders. A family with no known
// hex renders neutral rather than a guessed colour. Items with no
// colorFamily recorded are counted separately as unknown — missing metadata
// is not a negative, and the UI says how many items it covers.

import { resolveOutfitColorHex } from '@/lib/outfit-color-swatch';

export type ColorDistributionSegment = {
  family: string;
  count: number;
  /** Share of classified items (0–1). */
  share: number;
  /** The family's actual garment colour, or null when unknown (render neutral). */
  hex: string | null;
};

export type ColorDistribution = {
  segments: ColorDistributionSegment[];
  /** Items with no colourFamily recorded — unknown, not a negative. */
  unknownCount: number;
  classifiedCount: number;
};

export function buildColorDistribution(
  colorFamilyCounts: Record<string, number>,
  itemCount: number,
): ColorDistribution {
  const entries = Object.entries(colorFamilyCounts)
    .filter(([, count]) => count > 0)
    .sort(([aFamily, aCount], [bFamily, bCount]) => bCount - aCount || aFamily.localeCompare(bFamily));
  const classifiedCount = entries.reduce((sum, [, count]) => sum + count, 0);
  return {
    segments: entries.map(([family, count]) => ({
      family,
      count,
      share: classifiedCount > 0 ? count / classifiedCount : 0,
      hex: resolveOutfitColorHex(family),
    })),
    unknownCount: Math.max(0, itemCount - classifiedCount),
    classifiedCount,
  };
}
