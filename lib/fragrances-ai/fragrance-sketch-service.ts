// On-device port of backend/src/modules/fragrances/fragrance-sketch.service.ts,
// as part of the local-first migration's secondary style features phase.
// Synchronous, same collapse as every other *-sketch-service.ts in this
// migration — the backend's job/poll pattern existed only for Render's
// ephemeral filesystem and shared-process concurrency limits.

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { localImageToDataUrl } from '@/lib/closet-ai/closet-ai-service';
import { imageUriFor, saveImageBase64 } from '@/lib/images/local-image-store';
import {
  buildFragranceBottleDescriptionJsonSchema,
  buildFragranceSketchPrompt,
  BOTTLE_DESCRIPTION_PROMPT,
  fragranceBottleDescriptionSchema,
  type FragranceBottleDescription,
} from '@/domain/ai-prompts/fragrance-sketch.prompts';

type SketchInput = {
  brand: string;
  name: string;
  concentration?: string | null;
  imageUrl?: string | null;
};

async function describeBottleFromImage(imageUrl: string, onUsage?: OnUsage): Promise<FragranceBottleDescription | null> {
  const dataUrl = localImageToDataUrl(imageUriFor(imageUrl));
  if (!dataUrl) return null;

  const modelConfig = await resolveModelConfig();
  return openAiClient.createStructuredResponse({
    schema: fragranceBottleDescriptionSchema,
    jsonSchema: buildFragranceBottleDescriptionJsonSchema(),
    instructions: BOTTLE_DESCRIPTION_PROMPT.instructions,
    userContent: [{ type: 'input_image', image_url: dataUrl, detail: 'high' }, { type: 'input_text', text: BOTTLE_DESCRIPTION_PROMPT.userText }],
    model: modelConfig.textModel,
    feature: 'fragrance-describe',
    onUsage,
  });
}

export async function generateFragranceBottleSketchLocally(
  input: SketchInput,
  id: string,
  onUsage?: OnUsage,
): Promise<{ imagePath: string; mimeType: string }> {
  // A failed/unavailable image never blocks the sketch attempt — falls
  // through to buildFragranceSketchPrompt's no-description branch, which
  // renders a tasteful generic bottle for the identity instead.
  const description = input.imageUrl ? await describeBottleFromImage(input.imageUrl, onUsage).catch(() => null) : null;

  const prompt = buildFragranceSketchPrompt({
    brand: input.brand,
    name: input.name,
    concentration: input.concentration,
    description,
  });

  const modelConfig = await resolveModelConfig();
  const generatedImage = await openAiClient.generateImage({
    prompt,
    model: modelConfig.garmentSketchModel,
    fallbackModels: modelConfig.imageModelFallbacks,
    size: '1024x1024',
    quality: modelConfig.garmentSketchQuality,
    outputFormat: 'jpeg',
    feature: 'fragrance-sketch',
    logContext: { id },
    onUsage,
  });

  const saved = await saveImageBase64('fragrance-sketch', id, generatedImage.base64, generatedImage.mimeType);
  return { imagePath: saved.imagePath, mimeType: generatedImage.mimeType };
}
