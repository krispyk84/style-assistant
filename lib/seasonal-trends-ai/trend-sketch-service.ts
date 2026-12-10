// On-device port of backend/src/modules/seasonal-trends/trend-sketch.service.ts,
// as part of the local-first migration's secondary style features phase.
// Simplified relative to the backend version: no stale-retry/prune sweep
// (that existed for a 24/7 multi-tenant server recovering from restarts and
// reclaiming shared storage; a single device doesn't accumulate orphaned
// rows the same way, and the user can always force-refresh a season to
// regenerate anything that failed). ensureSketchesForFreshProfile and
// getSketchStatuses are the two pieces anything on-device actually needs.

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { imageUriFor, saveImageBase64 } from '@/lib/images/local-image-store';
import { runWithConcurrencyLimit } from '@/domain/shared/concurrency-limit';
import { buildTrendSketchPrompt, type TrendSketchInput } from '@/domain/ai-prompts/trend-sketch.prompts';
import {
  findTrendSketchByKey,
  createPendingTrendSketch,
  touchTrendSketchLastSeen,
  updateTrendSketch,
} from '@/lib/db/repositories/trend-sketches.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import { randomUuid } from '@/lib/uuid';

const GENERATION_CONCURRENCY = 3;

async function generateSketch(id: string, trend: TrendSketchInput, database: AnyVestureDb, onUsage?: OnUsage) {
  try {
    const prompt = buildTrendSketchPrompt(trend);
    const modelConfig = await resolveModelConfig();
    const generatedImage = await openAiClient.generateImage({
      prompt,
      model: modelConfig.garmentSketchModel,
      fallbackModels: modelConfig.imageModelFallbacks,
      size: '1024x1536',
      quality: modelConfig.garmentSketchQuality,
      outputFormat: 'jpeg',
      feature: 'trend-sketch',
      logContext: { trendSketchId: id, name: trend.name },
      onUsage,
    });

    const saved = await saveImageBase64('trend-sketch', id, generatedImage.base64, generatedImage.mimeType);
    await updateTrendSketch(id, { status: 'ready', imagePath: saved.imagePath, imageMimeType: generatedImage.mimeType }, database);
  } catch (error) {
    console.error('[trend-sketch] generation failed', { id, name: trend.name, error });
    await updateTrendSketch(id, { status: 'failed', errorMessage: error instanceof Error ? error.message : 'Unknown error.' }, database);
  }
}

/**
 * Called once per fresh profile generation (not per report view) — for each
 * of the newly-ranked trends, reuses an existing READY sketch matched by
 * normalized name (refreshing lastSeenAt so it survives the season
 * boundary) or kicks off generation for a trend seen for the first time.
 * Fire-and-forget: never blocks profile persistence on image generation.
 */
export function ensureSketchesForFreshProfileLocally(fashionGender: string, trends: TrendSketchInput[], database: AnyVestureDb, onUsage?: OnUsage): void {
  void (async () => {
    const toGenerate: { id: string; trend: TrendSketchInput }[] = [];
    for (const trend of trends) {
      try {
        const existing = await findTrendSketchByKey(fashionGender, trend.name, database);
        if (existing) {
          if (existing.status === 'ready') {
            await touchTrendSketchLastSeen(existing.id, database);
            continue;
          }
          // R4-W: a row stuck at 'pending' (app killed mid-generation) or
          // 'failed' is regenerated instead of skipped — the old
          // skip-any-existing-row logic left it stuck forever, despite the
          // header comment claiming force-refresh regenerates failures
          // (force-refresh goes through this same path). generateSketch
          // overwrites the row's status on completion, so reusing the
          // existing id is safe.
          toGenerate.push({ id: existing.id, trend });
          continue;
        }
        const id = randomUuid();
        await createPendingTrendSketch(id, fashionGender, trend, database);
        toGenerate.push({ id, trend });
      } catch (error) {
        console.error('[trend-sketch] ensure failed', { fashionGender, name: trend.name, error });
      }
    }
    await runWithConcurrencyLimit(toGenerate, GENERATION_CONCURRENCY, ({ id, trend }) => generateSketch(id, trend, database, onUsage));
  })();
}

/** Pure read — looks up each trend's current sketch status/url without writing anything. */
export async function getTrendSketchStatusesLocally(
  fashionGender: string,
  trendNames: string[],
  database: AnyVestureDb,
): Promise<Map<string, { sketchStatus: 'pending' | 'ready' | 'failed' | null; sketchImageUrl: string | null }>> {
  const entries = await Promise.all(
    trendNames.map(async (name) => {
      const record = await findTrendSketchByKey(fashionGender, name, database);
      return [
        name,
        {
          sketchStatus: (record?.status as 'pending' | 'ready' | 'failed' | undefined) ?? null,
          sketchImageUrl: record?.imagePath ? imageUriFor(record.imagePath) : null,
        },
      ] as const;
    }),
  );
  return new Map(entries);
}
