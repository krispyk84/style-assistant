// ── Wardrobe intelligence: local-first closet analysis (WP1b, Dec 2026) ───────
// Ports "Analyse my closet" on-device. The old backend implementation is
// retired with Render; the local-first service previously delegated to the
// mock, which unconditionally returned UNAVAILABLE.
//
// Two contracts govern this module (recorded in VESTURE_MIGRATION_TRACKER.md
// §20):
//  (1) Deterministic score contract — the existing 40/35/25 composite engine
//      (config v1.0.0) is the SOLE numerical source of truth. total_score and
//      the five sub-scores are computed on-device from the shared stats
//      projection; the AI interpretation never modifies the score. The old
//      LLM-invented total_score is not carried over.
//  (2) AI interpretation contract — ONE structured OpenAI call producing both
//      Vittorio and Alessandra perspectives, fed the compact inventory
//      projection (deterministic stats + category coverage + garment names
//      and attributes + colour/material + preferences + wear history +
//      scoring breakdown as read-only context). No photos, no headshot, no
//      unrelated profile information, no whole database records.
//
// Cost discipline: opening the screen NEVER auto-generates a paid request.
// A hash change marks the cached interpretation STALE; only an explicit
// refresh re-runs the AI call. A failed AI refresh preserves the successful
// local computations and the cached insights (stale result + "last updated"
// note + retry). Concurrent calls for the same interpretation fingerprint
// share one in-flight AI call — no duplicate paid requests.
//
// Fingerprints are captured once at call start: a wardrobe change mid-call
// does not re-fingerprint the result; it stays associated with its original
// input fingerprint.

import { getClosetItems, type AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import {
  findLatestClosetAnalysisSnapshot,
  createClosetAnalysisSnapshot,
  type ClosetAnalysisSnapshotRow,
} from '@/lib/db/repositories/closet-analysis.repository';
import { computeWardrobeScore } from '@/domain/wardrobe-score/composite-score';
import type { ScoringClosetItem } from '@/domain/wardrobe-score/wardrobe-score.types';
import { loadScoringConfig } from '@/lib/wardrobe-score-ai/scoring-config';
import { scoreTrendRelevanceLocally } from '@/lib/wardrobe-score-ai/trend-relevance-service';
import {
  computeClosetHash,
  buildItemSignatures,
  buildDelta,
  computeScoreFingerprint,
  computeInterpretationFingerprint,
  hashPreferences,
  SCORING_METHODOLOGY_VERSION,
  ANALYSIS_EXCLUDED_CATEGORIES,
} from '@/domain/closet/closet-analysis-hash';
import {
  computeClosetStats,
  computeAnalysisBreakdown,
  deriveDeficientCategory,
  deriveExcessCategory,
  buildInterpretationIndex,
  buildClosetComposition,
} from '@/domain/closet/closet-analysis-stats';
import {
  closetInterpretationSchema,
  CLOSET_INTERPRETATION_JSON_SCHEMA,
  type ClosetInterpretation,
} from '@/domain/closet/closet-analysis-schemas';
import {
  buildClosetInterpretationSystemPrompt,
  buildClosetInterpretationUserPrompt,
  CLOSET_INTERPRETATION_PROMPT_VERSION,
  type ClosetInterpretationPromptInput,
} from '@/domain/ai-prompts/closet-interpretation.prompts';
import { openAiClient } from '@/lib/ai/openai-client';
import type { ClosetAnalyseResponse, ClosetAnalyseStylist } from '@/types/api';

export type ClosetAnalysisPreferences = {
  trendiness?: number;
  lastStylingFormality?: readonly string[];
  lastStylingClosetOnly?: boolean;
};

export type AnalyseClosetLocallyOptions = {
  /** Explicit refresh (the hook's Refresh button). Only this re-runs the AI interpretation call. */
  forceRefresh?: boolean;
  /** Personal style preferences for the interpretation prompt + fingerprint. Defaults to none. */
  preferences?: ClosetAnalysisPreferences;
  /** Test seam: replaces the single OpenAI interpretation call. */
  runInterpretation?: (input: ClosetInterpretationPromptInput) => Promise<ClosetInterpretation>;
};

/** The ≥10-eligible-items gate (mirrors the backend's rule: accessories and shoes don't count). */
export const CLOSET_ANALYSIS_MIN_ELIGIBLE_ITEMS = 10;
export const CLOSET_ANALYSIS_INSUFFICIENT_ITEMS_MESSAGE =
  'Add at least 10 clothing items to unlock closet analysis.';

/** In-flight AI interpretation calls, keyed by interpretation fingerprint — concurrent callers share one paid request. */
const inFlightInterpretations = new Map<string, Promise<ClosetInterpretation>>();

async function runInterpretationWithOpenAi(
  input: ClosetInterpretationPromptInput,
): Promise<ClosetInterpretation> {
  return openAiClient.createStructuredResponse({
    schema: closetInterpretationSchema,
    jsonSchema: CLOSET_INTERPRETATION_JSON_SCHEMA,
    instructions: buildClosetInterpretationSystemPrompt(),
    userContent: [{ type: 'input_text', text: buildClosetInterpretationUserPrompt(input) }],
    feature: 'closet-analyse',
  });
}

function runInterpretationDeduped(
  fingerprint: string,
  run: () => Promise<ClosetInterpretation>,
): Promise<ClosetInterpretation> {
  const existing = inFlightInterpretations.get(fingerprint);
  if (existing) return existing;
  const promise = run().finally(() => {
    if (inFlightInterpretations.get(fingerprint) === promise) inFlightInterpretations.delete(fingerprint);
  });
  inFlightInterpretations.set(fingerprint, promise);
  return promise;
}

function toResponse(input: {
  totalScore: number;
  summary: string;
  breakdown: ReturnType<typeof computeAnalysisBreakdown>;
  deficientCategory: string;
  excessCategory: string;
  delta: ReturnType<typeof buildDelta>;
  inventoryHash: string;
  vittorio: ClosetAnalyseStylist | null;
  alessandra: ClosetAnalyseStylist | null;
  interpretationStale: boolean;
  interpretationUpdatedAt: string | null;
  /** WP4: the deterministic composition + previous-score context the unified destination renders. */
  composition: ReturnType<typeof buildClosetComposition>;
  previousSubScores: ReturnType<typeof computeAnalysisBreakdown> | null;
  methodologyVersion: string;
  previousMethodologyVersion: string | null;
}): ClosetAnalyseResponse {
  return {
    total_score: input.totalScore,
    summary: input.summary,
    sub_scores: input.breakdown,
    deficient_category: input.deficientCategory,
    excess_category: input.excessCategory,
    vittorio: input.vittorio,
    alessandra: input.alessandra,
    delta: input.delta,
    closet_hash: input.inventoryHash,
    interpretationStale: input.interpretationStale,
    interpretationUpdatedAt: input.interpretationUpdatedAt,
    composition: input.composition,
    previous_sub_scores: input.previousSubScores,
    methodology_version: input.methodologyVersion,
    previous_methodology_version: input.previousMethodologyVersion,
  };
}

export async function analyseClosetLocally(
  database: AnyVestureDb,
  options: AnalyseClosetLocallyOptions = {},
): Promise<ClosetAnalyseResponse> {
  const allItems = await getClosetItems(database);

  const eligibleCount = allItems.filter((item) => !ANALYSIS_EXCLUDED_CATEGORIES.includes(item.category)).length;
  if (eligibleCount < CLOSET_ANALYSIS_MIN_ELIGIBLE_ITEMS) {
    throw new Error(CLOSET_ANALYSIS_INSUFFICIENT_ITEMS_MESSAGE);
  }

  const preferences = options.preferences ?? {};
  const config = loadScoringConfig();

  // Fingerprints captured once at call start — see the header comment.
  const inventoryHash = computeClosetHash(allItems);
  const scoreFingerprint = computeScoreFingerprint(allItems, config.scoringVersion);
  const itemSignatures = buildItemSignatures(allItems);

  // One shared stats projection → deterministic score, breakdown, callouts.
  const stats = computeClosetStats(allItems, config);
  const breakdown = computeAnalysisBreakdown(stats);
  const deficientCategory = deriveDeficientCategory(stats);
  const excessCategory = deriveExcessCategory(stats);

  const scoringItems: ScoringClosetItem[] = allItems.map((item) => ({
    id: item.id,
    title: item.title,
    category: item.category,
    subcategory: item.subcategory ?? null,
    brand: item.brand || null,
    primaryColor: item.primaryColor ?? null,
    colorFamily: item.colorFamily ?? null,
    material: item.material ?? null,
    formality: item.formality ?? null,
    silhouette: item.silhouette ?? null,
    pattern: item.pattern ?? null,
    weight: item.weight ?? null,
  }));
  const score = await computeWardrobeScore(scoringItems, config, {}, () => scoreTrendRelevanceLocally());
  const totalScore = score.compositeScore;

  const interpretationFingerprint = computeInterpretationFingerprint({
    inventoryHash,
    promptVersion: CLOSET_INTERPRETATION_PROMPT_VERSION,
    preferencesHash: hashPreferences(preferences),
    scoreBreakdown: { totalScore, subScores: { ...breakdown } },
  });

  const previous = await findLatestClosetAnalysisSnapshot(database);
  const usedCache =
    previous !== null &&
    previous.closetHash === inventoryHash &&
    previous.scoreFingerprint === scoreFingerprint;
  const delta = buildDelta({
    previous: previous ? { totalScore: previous.totalScore, itemSignatures: previous.itemSignatures } : null,
    currentTotalScore: totalScore,
    currentItemSignatures: itemSignatures,
    currentItemCount: allItems.length,
    usedCache,
  });

  const base = {
    totalScore,
    summary: score.summary,
    breakdown,
    deficientCategory,
    excessCategory,
    delta,
    inventoryHash,
    // WP4: the composition is the fresh deterministic projection (computed
    // above, same call) and the previous-score context comes from the
    // snapshot this delta was built against — the destination renders both
    // without a second computation or a second read.
    composition: buildClosetComposition(stats),
    previousSubScores: previous
      ? {
          formality_range: previous.formalityRange,
          color_versatility: previous.colorVersatility,
          seasonal_coverage: previous.seasonalCoverage,
          layering_options: previous.layeringOptions,
          occasion_coverage: previous.occasionCoverage,
        }
      : null,
    methodologyVersion: SCORING_METHODOLOGY_VERSION,
    previousMethodologyVersion: previous?.methodologyVersion ?? null,
  };

  const interpretationIsFresh = (snapshot: ClosetAnalysisSnapshotRow | null): snapshot is ClosetAnalysisSnapshotRow & {
    stylistAdvice: NonNullable<ClosetAnalysisSnapshotRow['stylistAdvice']>;
  } =>
    snapshot !== null &&
    snapshot.stylistAdvice !== null &&
    snapshot.interpretationFingerprint === interpretationFingerprint;

  const persistSnapshot = (snapshot: {
    interpretationFingerprint: string | null;
    promptVersion: string | null;
    stylistAdvice: ClosetAnalysisSnapshotRow['stylistAdvice'];
  }) =>
    createClosetAnalysisSnapshot(
      {
        closetHash: inventoryHash,
        itemCount: allItems.length,
        totalScore,
        formalityRange: breakdown.formality_range,
        colorVersatility: breakdown.color_versatility,
        seasonalCoverage: breakdown.seasonal_coverage,
        layeringOptions: breakdown.layering_options,
        occasionCoverage: breakdown.occasion_coverage,
        summary: score.summary,
        deficientCategory,
        excessCategory,
        itemSignatures,
        methodologyVersion: SCORING_METHODOLOGY_VERSION,
        scoreFingerprint,
        interpretationFingerprint: snapshot.interpretationFingerprint,
        promptVersion: snapshot.promptVersion,
        stylistAdvice: snapshot.stylistAdvice,
      },
      database,
    );

  // Opening the screen never auto-generates a paid request: a hash match
  // with a fresh interpretation returns the snapshot as-is, zero AI calls.
  if (!options.forceRefresh && interpretationIsFresh(previous)) {
    return toResponse({
      ...base,
      vittorio: previous.stylistAdvice.vittorio,
      alessandra: previous.stylistAdvice.alessandra,
      interpretationStale: false,
      interpretationUpdatedAt: previous.createdAt.toISOString(),
    });
  }

  // No explicit refresh: fresh deterministic parts + the stale cached
  // interpretation (if any). Persist the recomputed deterministic parts
  // only when they actually changed, so the delta chain stays correct
  // without a duplicate row per open.
  if (!options.forceRefresh) {
    if (!usedCache) {
      await persistSnapshot({
        interpretationFingerprint: previous?.interpretationFingerprint ?? null,
        promptVersion: previous?.promptVersion ?? null,
        stylistAdvice: previous?.stylistAdvice ?? null,
      });
    }
    return toResponse({
      ...base,
      vittorio: previous?.stylistAdvice?.vittorio ?? null,
      alessandra: previous?.stylistAdvice?.alessandra ?? null,
      interpretationStale: previous?.stylistAdvice != null,
      interpretationUpdatedAt: previous?.createdAt.toISOString() ?? null,
    });
  }

  // Explicit refresh: ONE AI interpretation call (deduplicated in flight).
  // A failed refresh preserves the successful local computations and the
  // cached insights — it returns the stale result, it does not throw.
  const promptInput: ClosetInterpretationPromptInput = {
    stats,
    totalScore,
    breakdown,
    deficientCategory,
    excessCategory,
    items: buildInterpretationIndex(allItems),
    preferences,
  };
  let interpretation: ClosetInterpretation;
  try {
    interpretation = await runInterpretationDeduped(interpretationFingerprint, () =>
      (options.runInterpretation ?? runInterpretationWithOpenAi)(promptInput),
    );
  } catch {
    if (!usedCache) {
      await persistSnapshot({
        interpretationFingerprint: previous?.interpretationFingerprint ?? null,
        promptVersion: previous?.promptVersion ?? null,
        stylistAdvice: previous?.stylistAdvice ?? null,
      });
    }
    // Stale only when cached advice exists AND it no longer matches the
    // current fingerprint — a failed refresh with a still-fresh cache is
    // not stale, it is just the previous result.
    return toResponse({
      ...base,
      vittorio: previous?.stylistAdvice?.vittorio ?? null,
      alessandra: previous?.stylistAdvice?.alessandra ?? null,
      interpretationStale: previous?.stylistAdvice != null && !interpretationIsFresh(previous),
      interpretationUpdatedAt: previous?.createdAt.toISOString() ?? null,
    });
  }

  const created = await persistSnapshot({
    interpretationFingerprint,
    promptVersion: CLOSET_INTERPRETATION_PROMPT_VERSION,
    stylistAdvice: interpretation,
  });
  return toResponse({
    ...base,
    vittorio: interpretation.vittorio,
    alessandra: interpretation.alessandra,
    interpretationStale: false,
    interpretationUpdatedAt: created.createdAt.toISOString(),
  });
}
