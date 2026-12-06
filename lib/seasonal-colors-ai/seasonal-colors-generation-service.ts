// On-device port of backend/src/modules/seasonal-colors/seasonal-colors.service.ts,
// as part of the local-first migration's secondary style features phase.
// Same OpenAI-instead-of-Gemini substitution as the other two trend/colour
// generation services in this phase, for the same reason.

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { getFashionSeason, type Hemisphere } from '@/domain/seasonal/season-math';
import {
  seasonalColorPaletteResponseSchema,
  SEASONAL_COLORS_OPENAI_JSON_SCHEMA,
  type SeasonalColor,
} from '@/domain/seasonal-colors/seasonal-colors.schemas';
import { buildSeasonalColorsInstructions, buildSeasonalColorsUserPrompt } from '@/domain/ai-prompts/seasonal-colors.prompts';
import {
  findCurrentSeasonalColorPalette,
  findMostRecentValidSeasonalColorPalette,
  createValidSeasonalColorPalette,
  createInvalidSeasonalColorPalette,
  type FashionGender,
  type SeasonalColorPaletteRow,
} from '@/lib/db/repositories/seasonal-color-palettes.repository';
import { findAllColorFeedback, upsertColorFeedback, clearColorFeedback, normalizeColorKey, type ColorFeedbackValue } from '@/lib/db/repositories/color-feedback.repository';
import { getProfile } from '@/lib/db/repositories/profiles.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import { ensureSketchesForFreshPaletteLocally, getColorSwatchSketchStatusesLocally } from './color-swatch-sketch-service';

type EnsureInput = {
  fashionGender: FashionGender;
  hemisphere: Hemisphere;
  region?: string;
};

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
      schema: seasonalColorPaletteResponseSchema,
      jsonSchema: SEASONAL_COLORS_OPENAI_JSON_SCHEMA,
      instructions: buildSeasonalColorsInstructions(params.fashionGender),
      userContent: [{
        type: 'input_text',
        text: buildSeasonalColorsUserPrompt({ season: params.season as never, year: params.year, fashionGender: params.fashionGender, regionOrLocation }),
      }],
      model: modelConfig.textModel,
      feature: 'seasonal-colors',
      onUsage,
    });

    const parsed = seasonalColorPaletteResponseSchema.safeParse(raw);

    if (!parsed.success) {
      const reason = parsed.error.issues.map((issue) => issue.message).join('; ').slice(0, 500);
      console.error('[seasonal-colors] response failed validation — keeping any existing valid palette', { ...params, reason });
      await createInvalidSeasonalColorPalette(
        { season: params.season, year: params.year, fashionGender: params.fashionGender, hemisphere: params.hemisphere },
        params.region ?? null,
        reason,
        raw,
        database,
      );
      return;
    }

    await createValidSeasonalColorPalette(
      { season: params.season, year: params.year, fashionGender: params.fashionGender, hemisphere: params.hemisphere },
      params.region ?? null,
      parsed.data,
      database,
    );

    // Tied to palette generation (once per season), not report views.
    ensureSketchesForFreshPaletteLocally(params.fashionGender, parsed.data.colors, database, onUsage);
  } catch (error) {
    console.error('[seasonal-colors] generation failed — the app continues on its existing/stale palette or no palette', { ...params, error });
  }
}

/** Pure DB read — never calls OpenAI. */
export async function getCurrentColorPaletteLocally(
  fashionGender: FashionGender,
  hemisphere: Hemisphere,
  database: AnyVestureDb,
): Promise<{ palette: SeasonalColorPaletteRow; isStale: boolean } | null> {
  const { season, year } = getFashionSeason(new Date(), hemisphere);
  const current = await findCurrentSeasonalColorPalette({ season, year, fashionGender, hemisphere }, database);
  if (current) return { palette: current, isStale: false };

  const stale = await findMostRecentValidSeasonalColorPalette(fashionGender, hemisphere, database);
  if (stale) return { palette: stale, isStale: true };

  return null;
}

/**
 * Human-facing colour list — attaches each colour's persisted swatch
 * status/url, plus a bestSuitedForUser flag computed from the device's own
 * profile.skinTone against each colour's (AI-generated) bestSuitedSkinTones
 * list.
 */
export async function getColorReportLocally(fashionGender: FashionGender, hemisphere: Hemisphere, database: AnyVestureDb) {
  const result = await getCurrentColorPaletteLocally(fashionGender, hemisphere, database);
  if (!result) return null;

  const colors = (result.palette.colors as unknown as SeasonalColor[]).sort((a, b) => a.rank - b.rank);
  const [sketchByName, profile, feedbackRows] = await Promise.all([
    getColorSwatchSketchStatusesLocally(fashionGender, colors.map((c) => c.name), database),
    getProfile(database),
    findAllColorFeedback(fashionGender, database),
  ]);
  const userSkinTone = profile?.skinTone ?? null;
  const feedbackMap = new Map(feedbackRows.map((row) => [row.colorNameKey, row.feedback as ColorFeedbackValue]));

  return {
    colors: colors.map((color) => ({
      ...color,
      sketchStatus: sketchByName.get(color.name)?.sketchStatus ?? null,
      sketchImageUrl: sketchByName.get(color.name)?.sketchImageUrl ?? null,
      bestSuitedForUser: userSkinTone !== null && color.bestSuitedSkinTones.includes(userSkinTone as SeasonalColor['bestSuitedSkinTones'][number]),
      userFeedback: feedbackMap.get(normalizeColorKey(color.name)) ?? null,
    })),
    isStale: result.isStale,
    generatedAt: result.palette.generatedAt,
  };
}

export function ensureCurrentColorPaletteLocally(input: EnsureInput, database: AnyVestureDb, onUsage?: OnUsage): void {
  const { season, year } = getFashionSeason(new Date(), input.hemisphere);
  const key = keyFor(season, year, input.fashionGender, input.hemisphere);

  if (inFlightGenerations.has(key)) return;

  const generation = (async () => {
    try {
      const existing = await findCurrentSeasonalColorPalette({ season, year, fashionGender: input.fashionGender, hemisphere: input.hemisphere }, database);
      if (existing) {
        // Backfill any missing sketches for the existing palette (same as
        // the backend's own ensureCurrentProfile — idempotent, skips any
        // colour that already has a row).
        const colors = existing.colors as unknown as SeasonalColor[];
        ensureSketchesForFreshPaletteLocally(input.fashionGender, colors, database, onUsage);
        return;
      }

      await generateAndPersist({ season, year, fashionGender: input.fashionGender, hemisphere: input.hemisphere, region: input.region }, database, onUsage);
    } catch (error) {
      console.error('[seasonal-colors] ensureCurrentProfile background check failed', { key, error });
    } finally {
      inFlightGenerations.delete(key);
    }
  })();

  inFlightGenerations.set(key, generation);
}

export function forceRefreshColorPaletteLocally(input: EnsureInput, database: AnyVestureDb, onUsage?: OnUsage): void {
  const { season, year } = getFashionSeason(new Date(), input.hemisphere);
  const key = keyFor(season, year, input.fashionGender, input.hemisphere);

  if (inFlightGenerations.has(key)) return;

  const generation = generateAndPersist({ season, year, fashionGender: input.fashionGender, hemisphere: input.hemisphere, region: input.region }, database, onUsage)
    .finally(() => inFlightGenerations.delete(key));

  inFlightGenerations.set(key, generation);
}

export async function setColorFeedbackLocally(fashionGender: string, colorName: string, feedback: ColorFeedbackValue | null, database: AnyVestureDb): Promise<void> {
  if (feedback === null) {
    await clearColorFeedback(fashionGender, colorName, database);
    return;
  }
  await upsertColorFeedback(fashionGender, colorName, feedback, database);
}
