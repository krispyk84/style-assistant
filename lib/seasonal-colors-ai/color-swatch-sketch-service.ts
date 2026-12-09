// On-device port of backend/src/modules/seasonal-colors/color-swatch-sketch.service.ts,
// as part of the local-first migration's secondary style features phase.
// Mirrors lib/seasonal-trends-ai/trend-sketch-service.ts's own simplification
// (no stale-retry/prune sweep -- see that file's header comment).

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { imageUriFor, saveImageBase64 } from '@/lib/images/local-image-store';
import { runWithConcurrencyLimit } from '@/domain/shared/concurrency-limit';
import { buildColorSwatchSketchPrompt, type ColorSwatchSketchInput } from '@/domain/ai-prompts/color-swatch-sketch.prompts';
import {
  findColorSwatchSketchByKey,
  createPendingColorSwatchSketch,
  touchColorSwatchSketchLastSeen,
  updateColorSwatchSketch,
} from '@/lib/db/repositories/color-swatch-sketches.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import { randomUuid } from '@/lib/uuid';

const GENERATION_CONCURRENCY = 3;

async function generateSketch(id: string, color: ColorSwatchSketchInput, database: AnyVestureDb, onUsage?: OnUsage) {
  try {
    const prompt = buildColorSwatchSketchPrompt(color);
    const modelConfig = await resolveModelConfig();
    const generatedImage = await openAiClient.generateImage({
      prompt,
      model: modelConfig.garmentSketchModel,
      fallbackModels: modelConfig.imageModelFallbacks,
      size: '1024x1536',
      quality: modelConfig.garmentSketchQuality,
      outputFormat: 'jpeg',
      feature: 'color-swatch-sketch',
      logContext: { colorSwatchSketchId: id, name: color.name },
      onUsage,
    });

    const saved = await saveImageBase64('color-swatch', id, generatedImage.base64, generatedImage.mimeType);
    await updateColorSwatchSketch(id, { status: 'ready', imagePath: saved.imagePath, imageMimeType: generatedImage.mimeType }, database);
  } catch (error) {
    console.error('[color-swatch-sketch] generation failed', { id, name: color.name, error });
    await updateColorSwatchSketch(id, { status: 'failed', errorMessage: error instanceof Error ? error.message : 'Unknown error.' }, database);
  }
}

/** Called once per fresh palette generation — mirrors trend-sketch-service.ts's ensureSketchesForFreshProfileLocally exactly. */
export function ensureSketchesForFreshPaletteLocally(fashionGender: string, colors: ColorSwatchSketchInput[], database: AnyVestureDb, onUsage?: OnUsage): void {
  void (async () => {
    const toGenerate: { id: string; color: ColorSwatchSketchInput }[] = [];
    for (const color of colors) {
      try {
        const existing = await findColorSwatchSketchByKey(fashionGender, color.name, database);
        if (existing) {
          if (existing.status === 'ready') {
            await touchColorSwatchSketchLastSeen(existing.id, database);
            continue;
          }
          // R4-W: same stuck-row fix as trend-sketch-service.ts — a row
          // stuck at 'pending' (app killed mid-generation) or 'failed' is
          // regenerated instead of skipped. generateSketch overwrites the
          // row's status on completion, so reusing the existing id is safe.
          toGenerate.push({ id: existing.id, color });
          continue;
        }
        const id = randomUuid();
        await createPendingColorSwatchSketch(id, fashionGender, color, database);
        toGenerate.push({ id, color });
      } catch (error) {
        console.error('[color-swatch-sketch] ensure failed', { fashionGender, name: color.name, error });
      }
    }
    await runWithConcurrencyLimit(toGenerate, GENERATION_CONCURRENCY, ({ id, color }) => generateSketch(id, color, database, onUsage));
  })();
}

/** Pure read — looks up each colour's current sketch status/url without writing anything. */
export async function getColorSwatchSketchStatusesLocally(
  fashionGender: string,
  colorNames: string[],
  database: AnyVestureDb,
): Promise<Map<string, { sketchStatus: 'pending' | 'ready' | 'failed' | null; sketchImageUrl: string | null }>> {
  const entries = await Promise.all(
    colorNames.map(async (name) => {
      const record = await findColorSwatchSketchByKey(fashionGender, name, database);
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
