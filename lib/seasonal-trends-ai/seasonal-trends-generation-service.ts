// On-device port of backend/src/modules/seasonal-trends/seasonal-trends.service.ts,
// as part of the local-first migration's secondary style features phase.
//
// Generates via OpenAI's structured-response API instead of the backend's
// Gemini text client -- Gemini's only real advantage there was reliable
// structured JSON output, which openAiClient.createStructuredResponse
// already provides everywhere else in this on-device app. Everything else
// (the season-math, the zod response schema, the scoring/report-building
// logic, the consumption side already stubbed into outfits/trips
// generation) is identical or already shared.

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { getFashionSeason, type Hemisphere } from '@/domain/seasonal/season-math';
import {
  seasonalTrendProfileResponseSchema,
  SEASONAL_TRENDS_OPENAI_JSON_SCHEMA,
  type FashionTrend,
} from '@/domain/seasonal/seasonal-trends.schemas';
import { buildSeasonalTrendsInstructions, buildSeasonalTrendsUserPrompt } from '@/domain/ai-prompts/seasonal-trends.prompts';
import { scoreTrend } from '@/domain/seasonal/seasonal-trend-guidance';
import type { TrendFeedbackValue } from '@/domain/seasonal/trend-key';
import {
  findCurrentSeasonalTrendProfile,
  findMostRecentValidSeasonalTrendProfile,
  createValidSeasonalTrendProfile,
  createInvalidSeasonalTrendProfile,
  type FashionGender,
  type SeasonalTrendProfileRow,
} from '@/lib/db/repositories/seasonal-trend-profiles.repository';
import { findAllTrendFeedback, upsertTrendFeedback, clearTrendFeedback, normalizeTrendKey } from '@/lib/db/repositories/trend-feedback.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import { ensureSketchesForFreshProfileLocally, getTrendSketchStatusesLocally } from './trend-sketch-service';

const TREND_REPORT_COUNT = 20;
type TrendReportFormality = 'business' | 'smart-casual' | 'casual';
const FORMALITY_SORT_ORDER: Record<TrendReportFormality, number> = { business: 0, 'smart-casual': 1, casual: 2 };

export type TrendReportEntry = {
  name: string;
  summary: string;
  formality: TrendReportFormality;
  lifecycle: FashionTrend['lifecycle'];
  garmentCategories: string[];
  silhouettes: string[];
  colours: string[];
  materialsOrTextures: string[];
  footwear: string[];
  accessories: string[];
};

function buildTrendReport(profile: { business: unknown; smartCasual: unknown; casual: unknown }, isStale: boolean): TrendReportEntry[] {
  const tagged: { trend: FashionTrend; formality: TrendReportFormality }[] = [
    ...((profile.business as FashionTrend[] | undefined) ?? []).map((trend) => ({ trend, formality: 'business' as const })),
    ...((profile.smartCasual as FashionTrend[] | undefined) ?? []).map((trend) => ({ trend, formality: 'smart-casual' as const })),
    ...((profile.casual as FashionTrend[] | undefined) ?? []).map((trend) => ({ trend, formality: 'casual' as const })),
  ];

  const seenNames = new Set<string>();
  const deduped = tagged.filter(({ trend }) => {
    const key = trend.name.trim().toLowerCase();
    if (seenNames.has(key)) return false;
    seenNames.add(key);
    return true;
  });

  return deduped
    .map((entry) => ({ ...entry, score: scoreTrend(entry.trend, isStale) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, TREND_REPORT_COUNT)
    .map(({ trend, formality }) => ({
      name: trend.name,
      summary: trend.summary,
      formality,
      lifecycle: trend.lifecycle,
      garmentCategories: trend.garmentCategories,
      silhouettes: trend.silhouettes,
      colours: trend.colours,
      materialsOrTextures: trend.materialsOrTextures,
      footwear: trend.footwear,
      accessories: trend.accessories,
    }));
}

type EnsureInput = {
  fashionGender: FashionGender;
  hemisphere: Hemisphere;
  region?: string;
};

// One centralized dedup point: concurrent ensure() calls for the same key
// all await the same in-flight promise instead of firing duplicate requests.
const inFlightGenerations = new Map<string, Promise<void>>();

function keyFor(season: string, year: number, fashionGender: FashionGender, hemisphere: Hemisphere) {
  return `${season}:${year}:${fashionGender}:${hemisphere}`;
}

async function generateAndPersist(
  params: { season: string; year: number; fashionGender: FashionGender; hemisphere: Hemisphere; region?: string },
  database: AnyVestureDb,
  onUsage?: OnUsage,
) {
  const regionOrLocation = params.region?.trim() || 'Unknown — assume mainstream North America';

  try {
    const modelConfig = await resolveModelConfig();
    const raw = await openAiClient.createStructuredResponse({
      schema: seasonalTrendProfileResponseSchema,
      jsonSchema: SEASONAL_TRENDS_OPENAI_JSON_SCHEMA,
      instructions: buildSeasonalTrendsInstructions(),
      userContent: [{
        type: 'input_text',
        text: buildSeasonalTrendsUserPrompt({
          season: params.season as never,
          year: params.year,
          fashionGender: params.fashionGender,
          regionOrLocation,
        }),
      }],
      model: modelConfig.textModel,
      feature: 'seasonal-trends',
      onUsage,
    });

    const parsed = seasonalTrendProfileResponseSchema.safeParse(raw);

    if (!parsed.success) {
      const reason = parsed.error.issues.map((issue) => issue.message).join('; ').slice(0, 500);
      console.error('[seasonal-trends] response failed validation — keeping any existing valid profile', { ...params, reason });
      await createInvalidSeasonalTrendProfile(
        { season: params.season, year: params.year, fashionGender: params.fashionGender, hemisphere: params.hemisphere },
        params.region ?? null,
        reason,
        raw,
        database,
      );
      return;
    }

    await createValidSeasonalTrendProfile(
      { season: params.season, year: params.year, fashionGender: params.fashionGender, hemisphere: params.hemisphere },
      params.region ?? null,
      parsed.data,
      database,
    );

    // Tied to profile generation (once per season), not report views — a
    // trend that recurs next season reuses its sketch via name matching.
    ensureSketchesForFreshProfileLocally(params.fashionGender, buildTrendReport(parsed.data, false), database, onUsage);
  } catch (error) {
    console.error('[seasonal-trends] generation failed — the app continues on its existing/stale profile or plain styling rules', { ...params, error });
  }
}

/**
 * Pure DB read — never calls OpenAI. Used internally by outfit generation
 * at prompt-build time, so it must always be fast and non-blocking. Falls
 * back to the most recent valid profile for this fashionGender+hemisphere
 * if the current season has no profile yet.
 */
export async function getCurrentTrendProfileLocally(
  fashionGender: FashionGender,
  hemisphere: Hemisphere,
  database: AnyVestureDb,
): Promise<{ profile: SeasonalTrendProfileRow; isStale: boolean } | null> {
  const { season, year } = getFashionSeason(new Date(), hemisphere);
  const current = await findCurrentSeasonalTrendProfile({ season, year, fashionGender, hemisphere }, database);
  if (current) return { profile: current, isStale: false };

  const stale = await findMostRecentValidSeasonalTrendProfile(fashionGender, hemisphere, database);
  if (stale) return { profile: stale, isStale: true };

  return null;
}

/**
 * Human-facing "Fashion Trend Report" — the same three formality-specific
 * lists flattened, deduped, and ranked into a single top-20.
 */
export async function getTrendReportLocally(fashionGender: FashionGender, hemisphere: Hemisphere, database: AnyVestureDb) {
  const result = await getCurrentTrendProfileLocally(fashionGender, hemisphere, database);
  if (!result) return null;

  const trends = buildTrendReport(result.profile, result.isStale)
    .sort((a, b) => FORMALITY_SORT_ORDER[a.formality] - FORMALITY_SORT_ORDER[b.formality]);

  const [sketchByName, feedbackRows] = await Promise.all([
    getTrendSketchStatusesLocally(fashionGender, trends.map((t) => t.name), database),
    findAllTrendFeedback(fashionGender, database),
  ]);
  const feedbackMap = new Map(feedbackRows.map((row) => [row.trendNameKey, row.feedback as TrendFeedbackValue]));

  return {
    trends: trends.map((trend) => ({
      ...trend,
      sketchStatus: sketchByName.get(trend.name)?.sketchStatus ?? null,
      sketchImageUrl: sketchByName.get(trend.name)?.sketchImageUrl ?? null,
      userFeedback: feedbackMap.get(normalizeTrendKey(trend.name)) ?? null,
    })),
    isStale: result.isStale,
    generatedAt: result.profile.generatedAt,
  };
}

/**
 * The one entry point that can trigger an OpenAI call. Safe to call from
 * multiple concurrent callers — dedupes in-flight generations per (season,
 * year, fashionGender, hemisphere) key, and never blocks the caller.
 */
export function ensureCurrentSeasonalTrendProfileLocally(input: EnsureInput, database: AnyVestureDb, onUsage?: OnUsage): void {
  const { season, year } = getFashionSeason(new Date(), input.hemisphere);
  const key = keyFor(season, year, input.fashionGender, input.hemisphere);

  if (inFlightGenerations.has(key)) return;

  const generation = (async () => {
    try {
      const existing = await findCurrentSeasonalTrendProfile(
        { season, year, fashionGender: input.fashionGender, hemisphere: input.hemisphere },
        database,
      );
      if (existing) return; // already have a current, valid profile — nothing to do

      await generateAndPersist({ season, year, fashionGender: input.fashionGender, hemisphere: input.hemisphere, region: input.region }, database, onUsage);
    } catch (error) {
      console.error('[seasonal-trends] ensureCurrentProfile background check failed', { key, error });
    } finally {
      inFlightGenerations.delete(key);
    }
  })();

  inFlightGenerations.set(key, generation);
}

/** Debug/manual refresh — same dedup guard, but skips the "already have one" check. */
export function forceRefreshSeasonalTrendProfileLocally(input: EnsureInput, database: AnyVestureDb, onUsage?: OnUsage): void {
  const { season, year } = getFashionSeason(new Date(), input.hemisphere);
  const key = keyFor(season, year, input.fashionGender, input.hemisphere);

  if (inFlightGenerations.has(key)) return;

  const generation = generateAndPersist({ season, year, fashionGender: input.fashionGender, hemisphere: input.hemisphere, region: input.region }, database, onUsage)
    .finally(() => inFlightGenerations.delete(key));

  inFlightGenerations.set(key, generation);
}

export async function setTrendFeedbackLocally(fashionGender: string, trendName: string, feedback: TrendFeedbackValue | null, database: AnyVestureDb): Promise<void> {
  if (feedback === null) {
    await clearTrendFeedback(fashionGender, trendName, database);
    return;
  }
  await upsertTrendFeedback(fashionGender, trendName, feedback, database);
}
