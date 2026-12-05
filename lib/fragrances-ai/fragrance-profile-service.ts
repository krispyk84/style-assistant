// On-device port of backend/src/modules/fragrances/fragrance-profile.service.ts,
// as part of the local-first migration's secondary style features phase.
//
// Catalog-first fragrance ingestion: catalog lookup by canonical key FIRST
// (zero LLM calls on a hit) -> only on a miss, call the LLM once -> re-check
// the catalog by the LLM's OWN (possibly corrected) canonical key, since it
// may fix a typo/variant -> only then create a new catalog row. This is the
// ONLY place the fragrance-profiling LLM call happens — never at outfit-
// recommendation time (load-owned-fragrances.ts only ever reads already-
// persisted rows).

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { localImageToDataUrl } from '@/lib/closet-ai/closet-ai-service';
import { imageUriFor } from '@/lib/images/local-image-store';
import { randomUuid } from '@/lib/uuid';
import {
  findFragranceByCanonicalKey,
  createFragrance,
  type FragranceRow,
} from '@/lib/db/repositories/fragrances.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import { buildFragranceProfilePrompt, fragranceProfileResponseSchema } from '@/domain/ai-prompts/fragrance-profile.prompts';
import { buildCanonicalKey, normalizeBrand, normalizeName } from '@/domain/fragrances/fragrance-normalize';

const RECOGNITION_CONFIDENCE_THRESHOLD = 0.6;

export type ProfileFragranceResult =
  | { status: 'found'; fragrance: FragranceRow }
  | { status: 'created'; fragrance: FragranceRow }
  | { status: 'needs_review'; confidence: number; hint: { brand: string | null; name: string | null; concentration: string | null } };

export async function resolveFragranceProfileLocally(
  input: {
    brand?: string;
    name?: string;
    concentration?: string;
    imageUrl?: string;
  },
  database: AnyVestureDb,
  onUsage?: OnUsage,
): Promise<ProfileFragranceResult> {
  if (input.brand?.trim() && input.name?.trim()) {
    const canonicalKey = buildCanonicalKey(input.brand, input.name, input.concentration);
    const existing = await findFragranceByCanonicalKey(canonicalKey, database);
    if (existing) return { status: 'found', fragrance: existing };
  }

  const dataUrl = input.imageUrl ? localImageToDataUrl(imageUriFor(input.imageUrl)) : null;
  const imageBlock = dataUrl ? { type: 'input_image' as const, image_url: dataUrl, detail: 'high' as const } : null;

  const { instructions, userContent, jsonSchema } = buildFragranceProfilePrompt({
    brand: input.brand ?? null,
    name: input.name ?? null,
    concentration: input.concentration ?? null,
    imageBlock,
  });

  const modelConfig = await resolveModelConfig();
  const result = await openAiClient.createStructuredResponse({
    schema: fragranceProfileResponseSchema,
    jsonSchema,
    instructions,
    userContent,
    model: modelConfig.textModel,
    feature: 'fragrance-profile',
    onUsage,
  });

  if (!result.recognized || result.confidence < RECOGNITION_CONFIDENCE_THRESHOLD || !result.canonicalBrand || !result.canonicalName) {
    return {
      status: 'needs_review',
      confidence: result.confidence,
      hint: {
        brand: result.canonicalBrand ?? input.brand ?? null,
        name: result.canonicalName ?? input.name ?? null,
        concentration: result.concentration ?? input.concentration ?? null,
      },
    };
  }

  const llmCanonicalKey = buildCanonicalKey(result.canonicalBrand, result.canonicalName, result.concentration);
  const existingAfterLlm = await findFragranceByCanonicalKey(llmCanonicalKey, database);
  if (existingAfterLlm) return { status: 'found', fragrance: existingAfterLlm };

  const now = new Date();
  const created = await createFragrance(
    {
      id: randomUuid(),
      brand: result.canonicalBrand,
      name: result.canonicalName,
      concentration: result.concentration ?? null,
      normalizedBrand: normalizeBrand(result.canonicalBrand),
      normalizedName: normalizeName(result.canonicalName),
      canonicalKey: llmCanonicalKey,
      topNotes: result.topNotes ?? null,
      middleNotes: result.middleNotes ?? null,
      baseNotes: result.baseNotes ?? null,
      mainAccords: result.mainAccords ?? null,
      primaryVibe: result.primaryVibe ?? null,
      secondaryVibes: result.secondaryVibes ?? null,
      seasonality: result.seasonality ?? null,
      dayNight: result.dayNight ?? null,
      formality: result.formality ?? null,
      profileSource: 'llm',
      profileModel: modelConfig.textModel,
      profileVersion: '1',
      profileConfidence: result.confidence,
      createdAt: now,
      updatedAt: now,
    },
    database,
  );

  return { status: 'created', fragrance: created };
}

/**
 * The manual-fallback path: no AI call at all — the user typed brand/name/
 * vibe/seasonality/formality themselves. Still goes through the same
 * catalog-dedup lookup so re-entering the same fragrance reuses one row.
 */
export async function createOrReuseManualFragranceLocally(
  input: {
    brand: string;
    name: string;
    concentration?: string | null;
    primaryVibe?: string | null;
    secondaryVibes?: string[] | null;
    seasonality?: Record<string, number> | null;
    formality?: Record<string, number> | null;
  },
  database: AnyVestureDb,
): Promise<FragranceRow> {
  const canonicalKey = buildCanonicalKey(input.brand, input.name, input.concentration);
  const existing = await findFragranceByCanonicalKey(canonicalKey, database);
  if (existing) return existing;

  const now = new Date();
  return createFragrance(
    {
      id: randomUuid(),
      brand: input.brand,
      name: input.name,
      concentration: input.concentration ?? null,
      normalizedBrand: normalizeBrand(input.brand),
      normalizedName: normalizeName(input.name),
      canonicalKey,
      primaryVibe: input.primaryVibe ?? null,
      secondaryVibes: input.secondaryVibes ?? null,
      seasonality: input.seasonality ?? null,
      formality: input.formality ?? null,
      profileSource: 'manual',
      profileConfidence: null,
      createdAt: now,
      updatedAt: now,
    },
    database,
  );
}
