// On-device port of backend/src/modules/selfie-review/selfie-review.service.ts,
// as part of the local-first migration's AI analysis & check flows phase.
// Same reasoning as compatibility-service.ts's header comment: the
// backend's selfieReviewRepository.create() is a write-only audit log with
// no read path anywhere, so nothing is persisted on-device either.

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { localImageToDataUrl } from '@/lib/closet-ai/closet-ai-service';
import { imageUriFor } from '@/lib/images/local-image-store';
import { getProfile } from '@/lib/db/repositories/profiles.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import { buildSelfieReviewInstructions, buildSelfieReviewUserPrompt } from '@/domain/ai-prompts/analysis.prompts';
import { selfieReviewJsonSchema, selfieReviewModelSchema } from '@/domain/analysis/schemas';
import { randomUuid } from '@/lib/uuid';
import type { AnalysisResponse } from '@/types/api';

export type SelfieReviewInput = {
  imageUrl?: string;
  imageFilename?: string;
  tier?: string;
  outfitTitle?: string;
  anchorItemDescription?: string;
};

export async function analyzeSelfieLocally(
  input: SelfieReviewInput,
  database: AnyVestureDb,
  onUsage?: OnUsage,
): Promise<AnalysisResponse> {
  const profile = await getProfile(database);
  const modelConfig = await resolveModelConfig();

  const userContent: Array<{ type: 'input_text'; text: string } | { type: 'input_image'; image_url: string; detail?: 'low' | 'high' | 'auto' }> = [
    {
      type: 'input_text',
      text: buildSelfieReviewUserPrompt({
        profile,
        outfitTitle: input.outfitTitle,
        anchorItemDescription: input.anchorItemDescription,
        tier: input.tier,
        imageFilename: input.imageFilename,
        styleGuideContext: undefined,
      }),
    },
  ];

  const dataUrl = input.imageUrl ? localImageToDataUrl(imageUriFor(input.imageUrl)) : null;
  if (dataUrl) userContent.push({ type: 'input_image', image_url: dataUrl, detail: 'high' });

  const aiOutput = await openAiClient.createStructuredResponse({
    schema: selfieReviewModelSchema,
    jsonSchema: {
      name: 'selfie_review_against_outfit',
      description: 'Selfie-based review of a completed menswear outfit.',
      schema: selfieReviewJsonSchema,
    },
    instructions: buildSelfieReviewInstructions(profile?.gender),
    userContent,
    model: modelConfig.textModel,
    feature: 'selfie-review',
    onUsage,
  });

  return {
    id: randomUuid(),
    createdAt: new Date().toISOString(),
    verdict: aiOutput.verdict,
    lookFidelity: aiOutput.lookFidelity,
    overallLook: aiOutput.overallLook,
    summary: aiOutput.summary,
    substitutionImpact: aiOutput.substitutionImpact,
    stylistNotes: aiOutput.summary ? [aiOutput.summary, ...aiOutput.substitutionImpact] : aiOutput.substitutionImpact,
    suggestedChanges: [],
  };
}
