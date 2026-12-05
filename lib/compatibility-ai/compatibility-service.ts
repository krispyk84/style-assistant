// On-device port of backend/src/modules/compatibility/compatibility.service.ts,
// as part of the local-first migration's AI analysis & check flows phase.
//
// The backend's compatibilityRepository.create() call is a write-only audit
// log -- no GET route exists anywhere and the frontend never reads it back
// (confirmed by reading every route file) -- so there is nothing to persist
// on-device either. This is a pure request -> one vision AI call -> response.

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { localImageToDataUrl } from '@/lib/closet-ai/closet-ai-service';
import { imageUriFor } from '@/lib/images/local-image-store';
import { getProfile } from '@/lib/db/repositories/profiles.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import { buildCompatibilityInstructions, buildCompatibilityUserPrompt } from '@/domain/ai-prompts/analysis.prompts';
import { compatibilityJsonSchema, compatibilityModelSchema } from '@/domain/analysis/schemas';
import { randomUuid } from '@/lib/uuid';
import type { AnalysisResponse } from '@/types/api';

export type CompatibilityCheckInput = {
  imageUrl?: string;
  imageFilename?: string;
  tier?: string;
  outfitTitle?: string;
  anchorItemDescription?: string;
  pieceName?: string;
  candidateItemDescription?: string;
};

export async function analyzePieceLocally(
  input: CompatibilityCheckInput,
  database: AnyVestureDb,
  onUsage?: OnUsage,
): Promise<AnalysisResponse> {
  const profile = await getProfile(database);
  const modelConfig = await resolveModelConfig();

  const userContent: Array<{ type: 'input_text'; text: string } | { type: 'input_image'; image_url: string; detail?: 'low' | 'high' | 'auto' }> = [
    {
      type: 'input_text',
      text: buildCompatibilityUserPrompt({
        profile,
        outfitTitle: input.outfitTitle,
        anchorItemDescription: input.anchorItemDescription,
        tier: input.tier,
        pieceName: input.pieceName,
        candidateItemDescription: input.candidateItemDescription,
        imageFilename: input.imageFilename,
        styleGuideContext: undefined,
      }),
    },
  ];

  const dataUrl = input.imageUrl ? localImageToDataUrl(imageUriFor(input.imageUrl)) : null;
  if (dataUrl) userContent.push({ type: 'input_image', image_url: dataUrl, detail: 'high' });

  const aiOutput = await openAiClient.createStructuredResponse({
    schema: compatibilityModelSchema,
    jsonSchema: {
      name: 'candidate_piece_compatibility',
      description: 'Compatibility verdict for a candidate menswear piece.',
      schema: compatibilityJsonSchema,
    },
    instructions: buildCompatibilityInstructions(profile?.gender),
    userContent,
    model: modelConfig.textModel,
    feature: 'compatibility-check',
    onUsage,
  });

  return {
    id: randomUuid(),
    createdAt: new Date().toISOString(),
    verdict: aiOutput.verdict,
    itemMatch: aiOutput.itemMatch,
    outfitFit: aiOutput.outfitFit,
    summary: aiOutput.summary,
    outfitImpact: aiOutput.outfitImpact,
    stylistNotes: aiOutput.summary ? [aiOutput.summary, ...aiOutput.outfitImpact] : aiOutput.outfitImpact,
    suggestedChanges: [],
  };
}
