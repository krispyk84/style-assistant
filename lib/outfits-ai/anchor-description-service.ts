// On-device port of
// backend/src/modules/outfits/anchor-description.service.ts, as part of the
// local-first migration's "Create a Look" cutover. Resolves the anchor
// item's structural description, drift-suppression terms, and (vision-
// sampled) color metadata used to lock color/construction across all 3
// independent tier sketches in a batch -- see tier-sketch-service.ts's
// header comment for why this must be computed ONCE per batch, not once
// per tier.

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import {
  ANCHOR_SKETCH_DESCRIPTION_INSTRUCTIONS,
  ANCHOR_SKETCH_DESCRIPTION_JSON_SCHEMA,
  ANCHOR_SKETCH_DESCRIPTION_USER_TEXT,
} from '@/domain/ai-prompts/anchor-description.prompts';
import { anchorSketchDescriptionSchema } from '@/domain/outfits/anchor-description.schemas';
import { extractTextBasedAntiDrift } from '@/domain/outfits/anchor-drift-negatives';
import type { AnchorColorMetadata } from '@/domain/ai-prompts/sketch-anchor-color';
import type { LocalOutfitResponse } from '@/lib/db/repositories/outfits.repository';

export type AnchorSketchInfo = {
  description: string;
  antiDrift: string;
  colorMetadata: AnchorColorMetadata | null;
};

// ── Per-brief anchor-description cache (Corrective Pass Phase 2) ────────────
//
// The identical anchor used to be re-described by a vision call once per
// slot — a 2-look brief paid for the same description twice. The
// description depends only on the anchor (same anchor, same brief), so it
// is cached per brief and reused across variant slots and tier
// regenerations within that brief. The cache key is the brief's base
// requestId (variant ids `${requestId}-vN` share their brief's base id) —
// callers pass it via resolveAnchorDescriptionForSketchCached; the
// uncached resolveAnchorDescriptionForSketch below is unchanged.
//
// The cached value is the promise itself, so concurrent slots awaiting the
// same description share one in-flight vision call instead of racing two.
// A rejected promise evicts itself so a later retry can run a fresh call.
// The cache is small and brief-scoped; entries are never evicted by time,
// only by clearAnchorDescriptionCache (tests) — a requestId is unique per
// submit, so a stale entry cannot serve a different brief.

export type AnchorDescriptionResult = { description: string; antiDrift: string | null; colorMetadata: AnchorColorMetadata | null };

const anchorDescriptionCache = new Map<string, Promise<AnchorDescriptionResult>>();

/** Base requestId for a brief: variant ids (`${requestId}-v2`) share their brief's cache entry. */
export function baseRequestIdForAnchorCache(requestId: string): string {
  return requestId.replace(/-v\d+$/, '');
}

export function resolveAnchorDescriptionForSketchCached(
  cacheKey: string,
  outfit: Pick<LocalOutfitResponse, 'input'>,
  resolveAnchorImageDataUrl: (imagePathOrUri: string) => string | null,
  onUsage?: OnUsage,
): Promise<AnchorDescriptionResult> {
  const cached = anchorDescriptionCache.get(cacheKey);
  if (cached) return cached;
  const promise = resolveAnchorDescriptionForSketch(outfit, resolveAnchorImageDataUrl, onUsage);
  anchorDescriptionCache.set(cacheKey, promise);
  promise.catch(() => {
    if (anchorDescriptionCache.get(cacheKey) === promise) anchorDescriptionCache.delete(cacheKey);
  });
  return promise;
}

/** Drops one cached anchor description, or the whole cache when called with no argument. */
export function clearAnchorDescriptionCache(cacheKey?: string): void {
  if (cacheKey === undefined) {
    anchorDescriptionCache.clear();
    return;
  }
  anchorDescriptionCache.delete(cacheKey);
}

/**
 * Calls OpenAI vision to produce a structurally precise description of ANY
 * anchor item (garments, footwear, bags, belts, hats, eyewear, watches,
 * jewellery) for sketch generation. Returns colorMetadata with a directly
 * sampled hex code so the sketch prompt can pin an exact color rather than
 * mapping a color word through a static dictionary.
 */
async function describeAnchorForSketch(imageDataUrl: string, onUsage?: OnUsage): Promise<AnchorSketchInfo | null> {
  try {
    const modelConfig = await resolveModelConfig();
    const result = await openAiClient.createStructuredResponse({
      schema: anchorSketchDescriptionSchema,
      jsonSchema: ANCHOR_SKETCH_DESCRIPTION_JSON_SCHEMA,
      instructions: ANCHOR_SKETCH_DESCRIPTION_INSTRUCTIONS,
      userContent: [
        { type: 'input_image', image_url: imageDataUrl, detail: 'high' },
        { type: 'input_text', text: ANCHOR_SKETCH_DESCRIPTION_USER_TEXT },
      ],
      model: modelConfig.textModel,
      feature: 'anchor-sketch-describe',
      onUsage,
    });
    return { description: result.description, antiDrift: result.antiDrift, colorMetadata: result.colorMetadata };
  } catch (error) {
    console.warn('[anchor-description] failed to describe anchor image for sketch — using text description fallback', error);
    return null;
  }
}

/**
 * Resolves the best anchor description, image-derived anti-drift terms, and
 * color metadata for sketch generation. `resolveAnchorImageDataUrl` converts
 * an anchor item's local image reference (a relative storage path or an
 * already-resolved file:// URI) into a data: URL ready for the vision call
 * -- injected rather than imported directly so this stays testable without
 * expo-file-system (same seam convention as lib/migration/*.ts).
 */
export async function resolveAnchorDescriptionForSketch(
  outfit: Pick<LocalOutfitResponse, 'input'>,
  resolveAnchorImageDataUrl: (imagePathOrUri: string) => string | null,
  onUsage?: OnUsage,
): Promise<AnchorDescriptionResult> {
  const anchorItems = outfit.input.anchorItems;

  if (anchorItems && anchorItems.length > 1) {
    const results = await Promise.all(
      anchorItems.map(async (item, index) => {
        const dataUrl = item.imagePath ? resolveAnchorImageDataUrl(item.imagePath) : null;
        if (dataUrl) {
          return (
            (await describeAnchorForSketch(dataUrl, onUsage)) ??
            { antiDrift: null, colorMetadata: null, description: item.description.trim() || `Anchor item ${index + 1}` }
          );
        }
        return { antiDrift: null, colorMetadata: null, description: item.description.trim() || `Anchor item ${index + 1}` };
      }),
    );
    const mergedAntiDrift = results.map((r) => r.antiDrift).filter(Boolean).join(', ') || null;
    // For multi-anchor, use the primary (first) anchor's color metadata.
    const primaryColorMetadata = results[0]?.colorMetadata ?? null;
    return {
      description: results.map((r) => r.description).filter(Boolean).join(' | '),
      antiDrift: mergedAntiDrift,
      colorMetadata: primaryColorMetadata,
    };
  }

  const anchorImagePath = outfit.input.anchorImagePath ?? anchorItems?.[0]?.imagePath ?? null;
  const anchorDescription = outfit.input.anchorItemDescription;
  const dataUrl = anchorImagePath ? resolveAnchorImageDataUrl(anchorImagePath) : null;

  if (dataUrl) {
    const result = await describeAnchorForSketch(dataUrl, onUsage);
    if (result) {
      const textDrift = extractTextBasedAntiDrift(anchorDescription);
      const combinedAntiDrift = [result.antiDrift || null, textDrift].filter(Boolean).join(', ') || null;
      return { description: result.description, antiDrift: combinedAntiDrift, colorMetadata: result.colorMetadata };
    }
    return { description: anchorDescription, antiDrift: extractTextBasedAntiDrift(anchorDescription), colorMetadata: null };
  }

  // Text-only anchor: no image, no color metadata.
  return { description: anchorDescription, antiDrift: extractTextBasedAntiDrift(anchorDescription), colorMetadata: null };
}
