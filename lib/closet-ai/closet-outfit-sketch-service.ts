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
import { saveImageBase64 } from '@/lib/images/local-image-store';
import { buildClosetOutfitSketchPrompt, type ClosetOutfitSketchItem } from '@/domain/ai-prompts/closet-outfit-sketch.prompts';
import { buildSubjectRenderingBrief } from '@/domain/closet/body-type-severity';

let cachedSubjectBrief: string | null = null;

/**
 * Computed once per app session (not once per outfit/call) -- the profile
 * rarely changes mid-session, and every outfit sketch in a single
 * generateOutfits batch must see the exact same body per the backend's own
 * comment ("computed once per outfit so every tier sketch sees the same
 * body"). Call resetSubjectBriefCache() after a profile edit so the next
 * sketch picks up the change.
 */
async function resolveSubjectBrief(): Promise<string> {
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
      }).block
    : 'slim neutral fashion figure';
  return cachedSubjectBrief;
}

export function resetSubjectBriefCache(): void {
  cachedSubjectBrief = null;
}

export async function generateClosetOutfitSketchLocally(
  outfitId: string,
  outfit: { title: string; items: ClosetOutfitSketchItem[] },
  onUsage?: OnUsage,
): Promise<{ imagePath: string; thumbnailPath: string; mimeType: string }> {
  const subjectBrief = await resolveSubjectBrief();
  const prompt = buildClosetOutfitSketchPrompt({
    outfitTitle: outfit.title,
    items: outfit.items,
    subjectBrief,
  });

  const modelConfig = await resolveModelConfig();

  const generatedImage = await openAiClient.generateImage({
    prompt,
    model: modelConfig.outfitSketchModel,
    fallbackModels: modelConfig.imageModelFallbacks,
    size: '1024x1536',
    quality: modelConfig.outfitSketchQuality,
    outputFormat: 'jpeg',
    feature: 'outfit-sketch',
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
