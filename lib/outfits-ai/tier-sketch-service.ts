// On-device port of backend/src/modules/outfits/tier-sketch.service.ts, as
// part of the local-first migration's "Create a Look" cutover. Generates
// full-outfit tier illustrations -- the "outfit" half of
// lib/ai/model-config.ts's model split (outfitSketchModel/outfitSketchQuality,
// gpt-image-2.6-sunburst/high by default), same as
// lib/closet-ai/closet-outfit-sketch-service.ts's full-outfit sketches.
//
// Deliberately synchronous, same reasoning as every other *-sketch-service.ts
// in this migration -- no job/poll table, the caller awaits this directly;
// the backend's job/poll pattern existed only for Render's ephemeral
// filesystem and shared-process concurrency limits, neither applicable
// on-device.
//
// Anchor color-locking across tiers: the anchor's description/color
// metadata must be resolved ONCE per batch (not once per tier) so all 3
// independent tier sketches render the anchor in the identical color --
// callers MUST compute it once (resolveAnchorDescriptionForSketch) and
// pass the same values into every generateTierSketch call in a batch,
// exactly like the subject rendering brief below.

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { record as recordTiming } from '@/lib/generation-timing';
import { checkVisualizationRequest } from '@/lib/ai/visualization-contract-check';
import { saveImageBase64 } from '@/lib/images/local-image-store';
import { buildTierSketchPrompt } from '@/domain/ai-prompts/tier-sketch.prompts';
import { pieceLabel } from '@/domain/ai-prompts/sketch-piece-helpers';
import type { AnchorColorMetadata } from '@/domain/ai-prompts/sketch-anchor-color';
import type { OutfitTierSlug } from '@/domain/contracts/outfits.contracts';
import type { LocalTierRecommendation } from '@/lib/db/repositories/outfits.repository';

function formatTierLabel(tier: OutfitTierSlug) {
  if (tier === 'smart-casual') return 'Smart Casual';
  return tier.charAt(0).toUpperCase() + tier.slice(1);
}

export type GeneratedTierSketch = { imagePath: string; thumbnailPath: string; mimeType: string };

export async function generateTierSketchLocally(
  requestId: string,
  anchorItemDescription: string,
  anchorAntiDrift: string | null,
  anchorColorMetadata: AnchorColorMetadata | null,
  subjectBrief: string,
  recommendation: LocalTierRecommendation,
  onUsage?: OnUsage,
  /** The user's own saved identity-reference photo, already resolved to a data: URI — null when none is saved. */
  headshotDataUrl?: string | null,
): Promise<GeneratedTierSketch> {
  const hasIdentityReference = Boolean(headshotDataUrl);

  const prompt = buildTierSketchPrompt({
    tierLabel: formatTierLabel(recommendation.tier),
    anchorItemDescription,
    anchorAntiDrift,
    anchorColorMetadata,
    subjectBrief,
    hasIdentityReference,
    // buildTierSketchPrompt only reads keyPieces/shoes/accessories off this
    // object -- the remaining TierRecommendationDto fields it declares
    // (sketchImageUrl/sketchStorageKey/sketchMimeType/sketchImageData) have
    // no on-device meaning (see LocalTierRecommendation's own header
    // comment) and are filled with harmless placeholders purely to satisfy
    // the shared domain type's shape.
    recommendation: {
      tier: recommendation.tier,
      title: recommendation.title,
      anchorItem: recommendation.anchorItem,
      keyPieces: recommendation.keyPieces,
      shoes: recommendation.shoes,
      accessories: recommendation.accessories,
      fitNotes: recommendation.fitNotes,
      whyItWorks: recommendation.whyItWorks,
      stylingDirection: recommendation.stylingDirection,
      detailNotes: recommendation.detailNotes,
      sketchStatus: 'pending',
      sketchImageUrl: null,
      sketchStorageKey: null,
      sketchMimeType: null,
      variantIndex: recommendation.variantIndex,
    },
  });

  // R4-W: visualization-contract wiring — validate the built request
  // (shape + prompt text) before the image call. Warn-and-continue only:
  // a validator false positive must never fail a user's sketch, so any
  // violation is logged and generation proceeds. Covers Style a piece, Ask
  // a stylist, tier variants, and regeneration (all funnel through here).
  checkVisualizationRequest(
    {
      identity: {
        referenceImageUrl: headshotDataUrl ?? null,
        hasIdentityReference,
        subjectBrief,
      },
      garments: {
        pieces: [
          { description: anchorItemDescription, closetItemId: null },
          ...recommendation.keyPieces.map((piece) => ({
            description: pieceLabel(piece),
            closetItemId: piece.metadata?.closetItemId ?? null,
          })),
          ...recommendation.shoes.map((piece) => ({
            description: pieceLabel(piece),
            closetItemId: piece.metadata?.closetItemId ?? null,
          })),
          ...recommendation.accessories.map((piece) => ({
            description: pieceLabel(piece),
            closetItemId: piece.metadata?.closetItemId ?? null,
          })),
        ],
        anchorDescription: anchorItemDescription,
        // The contract carries anti-drift terms as a list; the service holds
        // a single (possibly null) string, so wrap it.
        anchorAntiDrift: anchorAntiDrift ? [anchorAntiDrift] : null,
        anchorColor: anchorColorMetadata?.dominantColorName ?? null,
      },
      composition: { singleSubject: true, style: 'vesture-editorial-realism' },
      feature: 'outfit-sketch',
    },
    prompt,
    { service: 'tier-sketch', requestId, tier: recommendation.tier },
  );

  const modelConfig = await resolveModelConfig();

  // P1 decoupling instrumentation (latency report §4.1 point 7): image-call
  // start, base64 return, save completion — stage names/ids/model only.
  const illustrationStartedAt = Date.now();
  recordTiming('illustration-initiated', { requestId, tier: recommendation.tier, model: modelConfig.outfitSketchModel });
  const generatedImage = await openAiClient.generateImage({
    prompt,
    model: modelConfig.outfitSketchModel,
    fallbackModels: modelConfig.imageModelFallbacks,
    size: '1024x1536',
    quality: modelConfig.outfitSketchQuality,
    outputFormat: 'jpeg',
    feature: 'outfit-sketch',
    // Only attached when a real identity reference exists — moves this
    // specific call onto the reference-image path (a different, more
    // expensive billing shape than plain text-to-image). A user with no
    // saved headshot sees no cost change at all.
    styleRefImageUrls: hasIdentityReference ? [headshotDataUrl!] : undefined,
    logContext: { requestId, tier: recommendation.tier },
    onUsage,
  });

  recordTiming('illustration-image-returned', { requestId, tier: recommendation.tier, durationMs: Date.now() - illustrationStartedAt, model: modelConfig.outfitSketchModel });

  // 'tier-sketch' is the existing storage bucket for full-outfit
  // illustrations (lib/images/image-paths.ts's ImageCategory union).
  const saved = await saveImageBase64('tier-sketch', `${requestId}-${recommendation.tier}-${recommendation.variantIndex}`, generatedImage.base64, generatedImage.mimeType);
  recordTiming('illustration-saved', { requestId, tier: recommendation.tier, durationMs: Date.now() - illustrationStartedAt, model: modelConfig.outfitSketchModel });
  return saved;
}
