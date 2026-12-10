// On-device port of backend/src/modules/haircut-trends/haircut-trends.service.ts,
// as part of the local-first migration's secondary style features phase.
// Same OpenAI-instead-of-Gemini substitution as seasonal-trends-generation-service.ts,
// for the same reason (reliable structured JSON, no search-grounding lost).

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { getFashionSeason, type Hemisphere } from '@/domain/seasonal/season-math';
import {
  haircutTrendProfileResponseSchema,
  HAIRCUT_TRENDS_OPENAI_JSON_SCHEMA,
} from '@/domain/haircut/haircut-trends.schemas';
import { buildHaircutTrendsInstructions, buildHaircutTrendsUserPrompt } from '@/domain/ai-prompts/haircut-trends.prompts';
import {
  findCurrentHaircutTrendProfile,
  findMostRecentValidHaircutTrendProfile,
  createValidHaircutTrendProfile,
  createInvalidHaircutTrendProfile,
  type FashionGender,
  type HaircutTrendProfileRow,
} from '@/lib/db/repositories/haircut-trend-profiles.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';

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
      schema: haircutTrendProfileResponseSchema,
      jsonSchema: HAIRCUT_TRENDS_OPENAI_JSON_SCHEMA,
      instructions: buildHaircutTrendsInstructions(params.fashionGender),
      userContent: [{
        type: 'input_text',
        text: buildHaircutTrendsUserPrompt({ season: params.season, year: params.year, fashionGender: params.fashionGender, regionOrLocation }),
      }],
      model: modelConfig.textModel,
      feature: 'haircut-trends',
      onUsage,
    });

    const parsed = haircutTrendProfileResponseSchema.safeParse(raw);

    if (!parsed.success) {
      const reason = parsed.error.issues.map((issue) => issue.message).join('; ').slice(0, 500);
      console.error('[haircut-trends] response failed validation — keeping any existing valid profile', { ...params, reason });
      await createInvalidHaircutTrendProfile(
        { season: params.season, year: params.year, fashionGender: params.fashionGender, hemisphere: params.hemisphere },
        params.region ?? null,
        reason,
        raw,
        database,
      );
      return;
    }

    await createValidHaircutTrendProfile(
      { season: params.season, year: params.year, fashionGender: params.fashionGender, hemisphere: params.hemisphere },
      params.region ?? null,
      parsed.data,
      database,
    );
  } catch (error) {
    console.error('[haircut-trends] generation failed — the app continues on its existing/stale profile or the fixed curated list', { ...params, error });
  }
}

/** Pure DB read — never calls OpenAI. */
export async function getCurrentHaircutTrendProfileLocally(
  fashionGender: FashionGender,
  hemisphere: Hemisphere,
  database: AnyVestureDb,
): Promise<{ profile: HaircutTrendProfileRow; isStale: boolean } | null> {
  const { season, year } = getFashionSeason(new Date(), hemisphere);
  const current = await findCurrentHaircutTrendProfile({ season, year, fashionGender, hemisphere }, database);
  if (current) return { profile: current, isStale: false };

  const stale = await findMostRecentValidHaircutTrendProfile(fashionGender, hemisphere, database);
  if (stale) return { profile: stale, isStale: true };

  return null;
}

/**
 * The one entry point that can trigger an OpenAI call. Safe to call from
 * multiple concurrent callers — dedupes in-flight generations per key, and
 * never blocks the caller.
 */
export function ensureCurrentHaircutTrendProfileLocally(input: EnsureInput, database: AnyVestureDb, onUsage?: OnUsage): void {
  const { season, year } = getFashionSeason(new Date(), input.hemisphere);
  const key = keyFor(season, year, input.fashionGender, input.hemisphere);

  if (inFlightGenerations.has(key)) return;

  const generation = (async () => {
    try {
      const existing = await findCurrentHaircutTrendProfile({ season, year, fashionGender: input.fashionGender, hemisphere: input.hemisphere }, database);
      if (existing) return;

      await generateAndPersist({ season, year, fashionGender: input.fashionGender, hemisphere: input.hemisphere, region: input.region }, database, onUsage);
    } catch (error) {
      console.error('[haircut-trends] ensureCurrentProfile background check failed', { key, error });
    } finally {
      inFlightGenerations.delete(key);
    }
  })();

  inFlightGenerations.set(key, generation);
}

/** Debug/manual refresh — same dedup guard, but skips the "already have one" check. */
export function forceRefreshHaircutTrendProfileLocally(input: EnsureInput, database: AnyVestureDb, onUsage?: OnUsage): void {
  const { season, year } = getFashionSeason(new Date(), input.hemisphere);
  const key = keyFor(season, year, input.fashionGender, input.hemisphere);

  if (inFlightGenerations.has(key)) return;

  const generation = generateAndPersist({ season, year, fashionGender: input.fashionGender, hemisphere: input.hemisphere, region: input.region }, database, onUsage)
    .finally(() => inFlightGenerations.delete(key));

  inFlightGenerations.set(key, generation);
}
