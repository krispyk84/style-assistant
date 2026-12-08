// ── Wardrobe intelligence: AI interpretation contract (WP1b, Dec 2026) ─────────
// ONE structured OpenAI call producing both Vittorio and Alessandra
// perspectives. This schema is interpretation-only: it carries NO scoring —
// the deterministic engine is the sole numerical source of truth, the AI
// interpretation must never modify the score, and the old full
// closetAnalysisSchema (which asked the LLM to invent total_score and
// sub_scores fresh on every run — the source of the score-fluctuation
// complaint) is deliberately NOT reused here.
//
// Five additions per stylist is an established product decision — preserved
// — but a stylist may flag an addition as low_priority when the wardrobe is
// sufficiently complete in that area, instead of forcing an artificial
// deficiency.

import { z } from 'zod';

export const closetInterpretationRecommendationSchema = z.object({
  piece_name: z.string().min(1),
  reason: z.string().min(1),
  versatility_tags: z.array(z.string()),
  impact_score: z.number().min(0).max(100),
  /** The stylist may flag an addition as low priority when the wardrobe is already sufficiently complete here — do not force artificial deficiencies. */
  low_priority: z.boolean().optional(),
});

export const closetInterpretationStylistSchema = z
  .object({
    /** One sentence in the stylist's voice naming where the wardrobe is weak. */
    weak_note: z.string(),
    /** One sentence in the stylist's voice naming where the wardrobe is overloaded. */
    excess_note: z.string(),
    has_recommendations: z.boolean(),
    no_gap_message: z.string(),
    /** Exactly 5 category-level recommendations (or 0 if has_recommendations=false). */
    recommendations: z.array(closetInterpretationRecommendationSchema).max(5),
  })
  .superRefine((stylist, ctx) => {
    if (stylist.has_recommendations && stylist.recommendations.length !== 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'has_recommendations=true requires exactly 5 recommendations',
        path: ['recommendations'],
      });
    }
    if (!stylist.has_recommendations && stylist.recommendations.length !== 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'has_recommendations=false requires an empty recommendations array',
        path: ['recommendations'],
      });
    }
  });

export const closetInterpretationSchema = z.object({
  vittorio: closetInterpretationStylistSchema,
  alessandra: closetInterpretationStylistSchema,
});

export type ClosetInterpretation = z.infer<typeof closetInterpretationSchema>;
export type ClosetInterpretationStylist = z.infer<typeof closetInterpretationStylistSchema>;
export type ClosetInterpretationRecommendation = z.infer<typeof closetInterpretationRecommendationSchema>;

export const CLOSET_INTERPRETATION_JSON_SCHEMA = {
  name: 'closet_interpretation_response',
  schema: {
    type: 'object' as const,
    properties: {
      vittorio: {
        type: 'object' as const,
        properties: {
          weak_note: { type: 'string' as const },
          excess_note: { type: 'string' as const },
          has_recommendations: { type: 'boolean' as const },
          no_gap_message: { type: 'string' as const },
          recommendations: {
            type: 'array' as const,
            minItems: 0,
            maxItems: 5,
            items: {
              type: 'object' as const,
              properties: {
                piece_name: { type: 'string' as const },
                reason: { type: 'string' as const },
                versatility_tags: { type: 'array' as const, items: { type: 'string' as const } },
                impact_score: { type: 'number' as const },
                low_priority: { type: 'boolean' as const, description: 'True when this addition is a nice-to-have, not a gap — the wardrobe is already sufficiently complete here.' },
              },
              required: ['piece_name', 'reason', 'versatility_tags', 'impact_score'],
              additionalProperties: false,
            },
          },
        },
        required: ['weak_note', 'excess_note', 'has_recommendations', 'no_gap_message', 'recommendations'],
        additionalProperties: false,
      },
      alessandra: {
        type: 'object' as const,
        properties: {
          weak_note: { type: 'string' as const },
          excess_note: { type: 'string' as const },
          has_recommendations: { type: 'boolean' as const },
          no_gap_message: { type: 'string' as const },
          recommendations: {
            type: 'array' as const,
            minItems: 0,
            maxItems: 5,
            items: {
              type: 'object' as const,
              properties: {
                piece_name: { type: 'string' as const },
                reason: { type: 'string' as const },
                versatility_tags: { type: 'array' as const, items: { type: 'string' as const } },
                impact_score: { type: 'number' as const },
                low_priority: { type: 'boolean' as const, description: 'True when this addition is a nice-to-have, not a gap — the wardrobe is already sufficiently complete here.' },
              },
              required: ['piece_name', 'reason', 'versatility_tags', 'impact_score'],
              additionalProperties: false,
            },
          },
        },
        required: ['weak_note', 'excess_note', 'has_recommendations', 'no_gap_message', 'recommendations'],
        additionalProperties: false,
      },
    },
    required: ['vittorio', 'alessandra'],
    additionalProperties: false,
  },
  strict: true,
} as const;
