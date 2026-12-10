// On-device port of backend/src/modules/closet-fit-check/closet-fit-check.service.ts,
// as part of the local-first migration's AI analysis & check flows phase.
// Stateless -- the backend never persisted fit-check results either.
//
// The backend's imageUrlToDataUrl read from server disk/HTTP (its upload
// was already server-stored); on-device the candidate image is always
// already a local file:// URI or relative storage path, so this uses the
// same imageUriFor + localImageToDataUrl pattern as every other vision call
// in this migration.

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { localImageToDataUrl } from '@/lib/closet-ai/closet-ai-service';
import { imageUriFor } from '@/lib/images/local-image-store';
import { getProfile } from '@/lib/db/repositories/profiles.repository';
import { getClosetItems } from '@/lib/db/repositories/closet-items.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import {
  buildClosetFitCheckSystemPrompt,
  buildClosetFitCheckUserPrompt,
  type FitCheckClosetIndexItem,
} from '@/domain/ai-prompts/closet-fit-check.prompts';
import { CLOSET_FIT_CHECK_JSON_SCHEMA, closetFitCheckAiSchema } from '@/domain/closet-fit-check/closet-fit-check.schemas';
import { stripLeakedIdentifiers } from '@/domain/closet-fit-check/strip-leaked-identifiers';
import { CLOSET_FIT_CHECK_WEIGHTS, computeOverallScore, verdictFromScore, type ClosetFitCheckResponse } from '@/domain/contracts/closet-fit-check.contracts';

export type ClosetFitCheckInput = {
  uploadedImageUrl: string;
  notes?: string;
  trendiness?: number;
};

export async function evaluateClosetFitCheckLocally(
  input: ClosetFitCheckInput,
  database: AnyVestureDb,
  onUsage?: OnUsage,
): Promise<ClosetFitCheckResponse> {
  const [profile, closet] = await Promise.all([getProfile(database), getClosetItems(database)]);

  const dataUrl = localImageToDataUrl(imageUriFor(input.uploadedImageUrl));
  if (!dataUrl) throw new Error('The candidate image could not be read.');

  const closetIndex: FitCheckClosetIndexItem[] = closet.map((item) => ({
    id: item.id,
    name: item.title,
    category: item.category,
    subcategory: item.subcategory ?? null,
    color_family: item.colorFamily ?? null,
    primary_color: item.primaryColor ?? null,
    formality: item.formality ?? null,
    silhouette: item.silhouette ?? null,
    season: item.season ?? null,
    material: item.material ?? null,
    pattern: item.pattern ?? null,
    brand: item.brand?.trim() || null,
  }));

  const knownIds = closet.map((item) => item.id);
  const modelConfig = await resolveModelConfig();

  const aiOutput = await openAiClient.createStructuredResponse({
    schema: closetFitCheckAiSchema,
    jsonSchema: CLOSET_FIT_CHECK_JSON_SCHEMA,
    instructions: buildClosetFitCheckSystemPrompt(),
    userContent: [
      { type: 'input_image' as const, image_url: dataUrl, detail: 'high' as const },
      {
        type: 'input_text' as const,
        text: buildClosetFitCheckUserPrompt({
          profile,
          closetIndex,
          trendiness: input.trendiness,
          notes: input.notes,
        }),
      },
    ],
    model: modelConfig.textModel,
    feature: 'closet-fit-check',
    onUsage,
  });

  // Filter the AI-returned similar IDs against the actual inventory so a
  // hallucinated ID never leaks to the client.
  const validIds = new Set(knownIds);
  const similarClosetItemIds = aiOutput.similarClosetItemIds.filter((id) => validIds.has(id));

  const overallScore = computeOverallScore(aiOutput.scores);
  const verdict = verdictFromScore(overallScore);

  const sanitise = (text: string) => stripLeakedIdentifiers(text, knownIds);

  return {
    item: aiOutput.item,
    scores: aiOutput.scores,
    weights: CLOSET_FIT_CHECK_WEIGHTS,
    overallScore,
    verdict,
    summary: sanitise(aiOutput.summary),
    reasoning: {
      trendiness:                sanitise(aiOutput.reasoning.trendiness),
      profileFit:                sanitise(aiOutput.reasoning.profileFit),
      redundancyComplementarity: sanitise(aiOutput.reasoning.redundancyComplementarity),
      stylistOpinion:            sanitise(aiOutput.reasoning.stylistOpinion),
      utility:                   sanitise(aiOutput.reasoning.utility),
    },
    closetImpact: sanitise(aiOutput.closetImpact),
    stylistTake: {
      vittorio:   sanitise(aiOutput.stylistTake.vittorio),
      alessandra: sanitise(aiOutput.stylistTake.alessandra),
    },
    similarClosetItemIds,
    imageUrl: input.uploadedImageUrl,
  };
}
