// On-device port of backend/src/modules/closet/closet-outfits.service.ts's
// generateOutfitSketch, as part of the local-first migration's closet
// outfit-generation cutover. Generates a FULL outfit illustration (every
// chosen item worn together) -- the "outfit" half of lib/ai/model-config.ts's
// model split (outfitSketchModel/outfitSketchQuality, gpt-image-2.6-sunburst/
// high by default), distinct from closet-sketch-service.ts's individual
// garment/accessory sketches (Flare).
//
// Deliberately synchronous, same reasoning as closet-sketch-service.ts's
// header comment -- no job/poll table, the caller awaits this directly.

import { db } from '@/lib/db/client';
import { getProfile } from '@/lib/db/repositories/profiles.repository';
import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { checkVisualizationRequest } from '@/lib/ai/visualization-contract-check';
import { imageUriFor, saveImageBase64 } from '@/lib/images/local-image-store';
import { localImageToDataUrl } from '@/lib/closet-ai/closet-ai-service';
import { buildClosetOutfitSketchPrompt, type ClosetOutfitSketchItem } from '@/domain/ai-prompts/closet-outfit-sketch.prompts';
import { buildSubjectRenderingBrief } from '@/domain/closet/body-type-severity';

let cachedSubjectBrief: string | null = null;
// Cached alongside the subject brief, same session-level lifecycle (reset
// together on a profile edit) — null is a legitimate cached value (no
// headshot saved), so a separate "has this been computed" flag is needed
// rather than reusing a falsy check.
let cachedHeadshotDataUrl: string | null | undefined;

/**
 * Computed once per app session (not once per outfit/call) -- the profile
 * rarely changes mid-session, and every outfit sketch in a single
 * generateOutfits batch must see the exact same body per the backend's own
 * comment ("computed once per outfit so every tier sketch sees the same
 * body"). Call resetSubjectBriefCache() after a profile edit so the next
 * sketch picks up the change.
 */
async function resolveSubjectBrief(hasIdentityReference: boolean): Promise<string> {
  if (cachedSubjectBrief) return cachedSubjectBrief;
  const profile = await getProfile(db);
  cachedSubjectBrief = profile
    ? buildSubjectRenderingBrief({
        gender: profile.gender,
        heightCm: profile.heightCm,
        weightKg: profile.weightKg,
        bodyType: profile.bodyType,
        weightDistribution: profile.weightDistribution,
        fitTendency: profile.fitTendency,
        skinTone: profile.skinTone,
        hairColor: profile.hairColor,
        hasIdentityReference,
      }).block
    : 'slim neutral fashion figure';
  return cachedSubjectBrief;
}

/** Resolves the user's own saved identity-reference photo to a data: URI, or null when none is saved — same resolve-once-per-session caching as resolveSubjectBrief above. */
async function resolveHeadshotDataUrl(): Promise<string | null> {
  if (cachedHeadshotDataUrl !== undefined) return cachedHeadshotDataUrl;
  const profile = await getProfile(db);
  cachedHeadshotDataUrl = profile?.headshotImagePath
    ? (profile.headshotImagePath.startsWith('data:') ? profile.headshotImagePath : localImageToDataUrl(imageUriFor(profile.headshotImagePath)))
    : null;
  return cachedHeadshotDataUrl;
}

export function resetSubjectBriefCache(): void {
  cachedSubjectBrief = null;
  cachedHeadshotDataUrl = undefined;
}

// Mirrors the prompt builder's own describeItem (closet-outfit-sketch.
// prompts.ts, module-private) — the same title + stored-metadata wording
// the prompt itself renders — so the contract request carries the real
// piece descriptions rather than bare titles.
function describeClosetOutfitItem(item: ClosetOutfitSketchItem): string {
  const color = item.primaryColor || item.colorFamily;
  const details = [color, item.pattern, item.material, item.silhouette].filter(Boolean).join(', ');
  return details ? `${item.title} (${details})` : item.title;
}

export async function generateClosetOutfitSketchLocally(
  outfitId: string,
  outfit: { title: string; items: ClosetOutfitSketchItem[] },
  onUsage?: OnUsage,
): Promise<{ imagePath: string; thumbnailPath: string; mimeType: string }> {
  const headshotDataUrl = await resolveHeadshotDataUrl();
  const subjectBrief = await resolveSubjectBrief(Boolean(headshotDataUrl));
  const prompt = buildClosetOutfitSketchPrompt({
    outfitTitle: outfit.title,
    items: outfit.items,
    subjectBrief,
    hasIdentityReference: Boolean(headshotDataUrl),
  });

  // R4-W: visualization-contract wiring — validate the built request
  // (shape + prompt text) before the image call. Warn-and-continue only:
  // a validator false positive must never fail a user's sketch, so any
  // violation is logged and generation proceeds. Covers closet-outfit
  // variations and accessory toggles (all funnel through here).
  // ClosetOutfitSketchItem carries no closetItemId yet — pass null rather
  // than threading the id through in this package.
  checkVisualizationRequest(
    {
      identity: {
        referenceImageUrl: headshotDataUrl,
        hasIdentityReference: Boolean(headshotDataUrl),
        subjectBrief,
      },
      garments: {
        pieces: outfit.items.map((item) => ({ description: describeClosetOutfitItem(item), closetItemId: null })),
      },
      composition: { singleSubject: true, style: 'vesture-editorial-realism' },
      feature: 'outfit-sketch',
    },
    prompt,
    { service: 'closet-outfit-sketch', outfitId, outfitTitle: outfit.title },
  );

  const modelConfig = await resolveModelConfig();

  const generatedImage = await openAiClient.generateImage({
    prompt,
    model: modelConfig.outfitSketchModel,
    fallbackModels: modelConfig.imageModelFallbacks,
    size: '1024x1536',
    quality: modelConfig.outfitSketchQuality,
    outputFormat: 'jpeg',
    feature: 'outfit-sketch',
    styleRefImageUrls: headshotDataUrl ? [headshotDataUrl] : undefined,
    logContext: { outfitId, outfitTitle: outfit.title },
    onUsage,
  });

  // 'tier-sketch' is the existing storage bucket for full-outfit
  // illustrations (lib/images/image-paths.ts's ImageCategory union) --
  // reused here rather than adding a new category, since this is the same
  // kind of artifact (a full outfit worn by a figure), just produced by
  // the closet-outfits generation path instead of the AI-recommended-tier path.
  return saveImageBase64('tier-sketch', outfitId, generatedImage.base64, generatedImage.mimeType);
}
