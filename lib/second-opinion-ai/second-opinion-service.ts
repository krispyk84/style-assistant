// On-device port of backend/src/modules/second-opinion/second-opinion.service.ts,
// as part of the local-first migration's AI analysis & check flows phase.
// Fully stateless -- no persistence on either platform (the backend never
// had a repository for this either), so this is a pure request -> one AI
// call -> response, no DB involved at all.
//
// Style guide retrieval always stubs to undefined here, matching every
// other domain ported so far -- no on-device RAG data source.

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { getProfile } from '@/lib/db/repositories/profiles.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import { buildSecondOpinionInstructions, buildSecondOpinionUserPrompt, type StylistId } from '@/domain/ai-prompts/second-opinion.prompts';
import { secondOpinionJsonSchema, secondOpinionModelSchema } from '@/domain/second-opinion/second-opinion.schemas';
import { randomUuid } from '@/lib/uuid';

export type SecondOpinionInput = {
  stylistId: StylistId;
  outfitTitle?: string;
  tier?: string;
  anchorItem?: string;
  keyPieces?: string[];
  shoes?: string[];
  accessories?: string[];
  fitNotes?: string[];
  whyItWorks?: string;
  stylingDirection?: string;
};

export type SecondOpinionResult = {
  id: string;
  stylistId: StylistId;
  perspective: string;
  createdAt: string;
};

export async function getSecondOpinionLocally(
  input: SecondOpinionInput,
  database: AnyVestureDb,
  onUsage?: OnUsage,
): Promise<SecondOpinionResult> {
  const profile = await getProfile(database);
  const modelConfig = await resolveModelConfig();

  const aiOutput = await openAiClient.createStructuredResponse({
    schema: secondOpinionModelSchema,
    jsonSchema: {
      name: 'second_opinion_on_outfit',
      description: profile?.gender === 'woman' ? 'A stylist\'s second opinion on a recommended womenswear outfit.' : 'A stylist\'s second opinion on a recommended menswear outfit.',
      schema: secondOpinionJsonSchema,
    },
    instructions: buildSecondOpinionInstructions(input.stylistId, profile?.gender),
    userContent: [
      {
        type: 'input_text',
        text: buildSecondOpinionUserPrompt({
          profile,
          stylistId: input.stylistId,
          outfitTitle: input.outfitTitle,
          tier: input.tier,
          anchorItem: input.anchorItem,
          keyPieces: input.keyPieces,
          shoes: input.shoes,
          accessories: input.accessories,
          fitNotes: input.fitNotes,
          whyItWorks: input.whyItWorks,
          stylingDirection: input.stylingDirection,
          styleGuideContext: undefined,
        }),
      },
    ],
    model: modelConfig.textModel,
    feature: 'second-opinion',
    onUsage,
  });

  return {
    id: randomUuid(),
    stylistId: input.stylistId,
    perspective: aiOutput.perspective,
    createdAt: new Date().toISOString(),
  };
}
