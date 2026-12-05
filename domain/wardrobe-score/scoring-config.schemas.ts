import { z } from 'zod';

// Pure schema/type/lookup half of the original backend-only
// scoring-config.ts. The Node-specific JSON-file loader (createRequire +
// reading config/wardrobe-scoring.json off disk) stays backend-side
// (backend/src/modules/wardrobe-score/scoring-config.ts) and imports
// `configSchema` from here to parse it — on-device, a future loader reads
// the same JSON from a bundled asset instead and parses it with this same
// schema.

export const essentialItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  categories: z.array(z.string()),
  subcategories: z.array(z.string()).default([]),
  colorFamilies: z.array(z.string()).default([]),
  formality: z.array(z.string()).optional(),
  keywords: z.array(z.string()).default([]),
});

export const scoreBandSchema = z.object({
  min: z.number(),
  max: z.number(),
  label: z.string(),
  description: z.string(),
});

export const configSchema = z.object({
  scoringVersion: z.string(),
  dimensionWeights: z.object({
    essentialsCoverage: z.number(),
    versatilityFunctionality: z.number(),
    trendRelevance: z.number(),
  }),
  essentialsTierWeights: z.object({
    tier1: z.number(),
    tier2: z.number(),
    tier3: z.number(),
  }),
  scoreBands: z.array(scoreBandSchema),
  versatilityWeights: z.object({
    occasionSpread: z.number(),
    colorDistribution: z.number(),
    categoryGaps: z.number(),
    mixAndMatchPotential: z.number(),
  }),
  essentialsMasterList: z.object({
    tier1: z.array(essentialItemSchema),
    tier2: z.array(essentialItemSchema),
    tier3: z.array(essentialItemSchema),
  }),
});

export type ScoringConfig = z.infer<typeof configSchema>;
export type EssentialItem = z.infer<typeof essentialItemSchema>;
export type ScoreBand = z.infer<typeof scoreBandSchema>;

export function getScoreBand(score: number, config: ScoringConfig): ScoreBand {
  const band = config.scoreBands.find((b) => score >= b.min && score <= b.max);
  // Fallback to lowest band if somehow out of range
  return band ?? config.scoreBands[config.scoreBands.length - 1]!;
}
