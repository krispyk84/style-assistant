import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { openAiClient } from '../../ai/openai-client.js';
import { describeError } from '../../lib/http-error.js';
import { buildTierSketchPrompt } from '../../ai/prompts/tier-sketch.prompts.js';
import { buildSubjectRenderingBrief, type SubjectRenderingInput } from '../../ai/body-type-severity.js';
import type { OutfitResponse, OutfitTierSlug, TierRecommendationDto } from '../../contracts/outfits.contracts.js';
import { storageProvider } from '../../storage/index.js';
import { outfitsRepository } from './outfits.repository.js';
import { resolveAnchorDescriptionForSketch, type AnchorColorMetadata } from './anchor-description.service.js';

function formatTierLabel(tier: OutfitTierSlug) {
  if (tier === 'smart-casual') {
    return 'Smart Casual';
  }

  return tier.charAt(0).toUpperCase() + tier.slice(1);
}

async function generateSingleTierSketch(
  requestId: string,
  anchorItemDescription: string,
  anchorColorMetadata: AnchorColorMetadata | null,
  anchorAntiDrift: string | null,
  subjectBrief: string,
  recommendation: TierRecommendationDto,
  supabaseUserId?: string,
  headshotImageUrl?: string | null,
) {
  try {
    // Only a real, already-uploaded https:// URL is usable as a reference
    // image — see profile.contracts.ts's headshotImageUrl comment.
    const hasIdentityReference = Boolean(headshotImageUrl && headshotImageUrl.startsWith('https://'));

    const prompt = buildTierSketchPrompt({
      tierLabel: formatTierLabel(recommendation.tier),
      anchorItemDescription,
      anchorColorMetadata,
      anchorAntiDrift,
      subjectBrief,
      recommendation,
      hasIdentityReference,
    });

    logger.info(
      {
        requestId,
        tier: recommendation.tier,
        anchorColorMetadata,
        promptColorSection: prompt.slice(prompt.indexOf('ANCHOR COLOR'), prompt.indexOf('ANCHOR COLOR') + 500).trim() || '(no color lock)',
      },
      '[anchor-color] Sketch prompt color lock'
    );

    const generatedImage = await openAiClient.generateImage({
      prompt,
      model: env.OPENAI_OUTFIT_SKETCH_MODEL,
      size: '1024x1536',
      quality: env.OPENAI_OUTFIT_SKETCH_QUALITY,
      outputFormat: 'jpeg',
      supabaseUserId,
      feature: 'outfit-sketch',
      // Only attached when a real identity reference exists — this moves
      // the call onto the Responses-API reference-image path (a different,
      // more expensive billing shape than plain text-to-image, see
      // openai-client.ts's own comment) instead of unconditionally for
      // every generation. A user with no saved headshot sees no cost
      // change at all.
      styleRefImageUrls: hasIdentityReference ? [headshotImageUrl!] : undefined,
      logContext: { requestId, tier: recommendation.tier },
    });

    const storedFile = await storageProvider.storeGeneratedFile({
      category: 'tier-sketch',
      fileExtension: '.jpg',
      mimeType: generatedImage.mimeType,
      data: generatedImage.data,
    });

    await outfitsRepository.updateTierSketch(requestId, recommendation.tier, {
      sketchStatus: 'ready',
      sketchImageUrl: `${env.STORAGE_PUBLIC_BASE_URL}/outfits/${requestId}/sketch/${recommendation.tier}`,
      sketchStorageKey: storedFile.storageKey,
      sketchMimeType: generatedImage.mimeType,
      sketchImageData: generatedImage.data,
    });
  } catch (error) {
    const { code, message } = describeError(error);

    logger.error(
      {
        requestId,
        tier: recommendation.tier,
        errorCode: code,
        error,
      },
      'Tier sketch generation failed'
    );

    await outfitsRepository.updateTierSketch(requestId, recommendation.tier, {
      sketchStatus: 'failed',
      sketchImageUrl: null,
      sketchStorageKey: null,
      sketchMimeType: null,
      sketchImageData: null,
      sketchErrorCode: code,
      sketchErrorMessage: message,
    });
  }
}

export const tierSketchService = {
  async queueSketchesForOutfit(
    outfit: OutfitResponse,
    subject: SubjectRenderingInput,
    supabaseUserId?: string,
    headshotImageUrl?: string | null,
  ) {
    const { description: anchorItemDescription, antiDrift, colorMetadata } =
      await resolveAnchorDescriptionForSketch(outfit, supabaseUserId);

    // Build once — identical across all tiers so the figure never changes between Business/Smart Casual/Casual.
    const { block: subjectBrief } = buildSubjectRenderingBrief({ ...subject, hasIdentityReference: Boolean(headshotImageUrl) });

    logger.info(
      { requestId: outfit.requestId, anchorItemDescription, antiDrift, colorMetadata, subjectBrief, hasIdentityReference: Boolean(headshotImageUrl) },
      '[sketch] Anchor + subject brief resolved for tier sketches'
    );

    // Stagger the start of each tier's request — firing all 3 image-generation
    // calls (env.OPENAI_OUTFIT_SKETCH_MODEL) in the same instant is a
    // self-inflicted source of 429 rate-limit failures.
    const STAGGER_MS = 400;
    await Promise.all(
      outfit.recommendations.map(async (recommendation, index) => {
        if (index > 0) {
          await new Promise((resolve) => setTimeout(resolve, index * STAGGER_MS));
        }
        return generateSingleTierSketch(outfit.requestId, anchorItemDescription, colorMetadata, antiDrift, subjectBrief, recommendation, supabaseUserId, headshotImageUrl);
      })
    );
  },

  async queueSketchForTier(
    outfit: OutfitResponse,
    tier: OutfitTierSlug,
    subject: SubjectRenderingInput,
    supabaseUserId?: string,
    headshotImageUrl?: string | null,
  ) {
    const recommendation = outfit.recommendations.find((item) => item.tier === tier);
    if (!recommendation) return;

    const { description: anchorItemDescription, antiDrift, colorMetadata } =
      await resolveAnchorDescriptionForSketch(outfit, supabaseUserId);

    const { block: subjectBrief } = buildSubjectRenderingBrief({ ...subject, hasIdentityReference: Boolean(headshotImageUrl) });

    await generateSingleTierSketch(outfit.requestId, anchorItemDescription, colorMetadata, antiDrift, subjectBrief, recommendation, supabaseUserId, headshotImageUrl);
  },
};
