// On-device implementation of OutfitsService, as part of the local-first
// migration's "Create a Look" cutover -- the frontend-facing boundary for
// lib/outfits-ai/outfits-generation-service.ts, mirroring
// services/closet/local-first-closet-service.ts's own shape.
//
// Two mapping responsibilities live here, deliberately NOT pushed down into
// outfits-generation-service.ts (which stays request/response-agnostic of
// the frontend's exact wire format, matching every other *-generation-
// service.ts in this migration):
//   1. Frontend CreateLookInput -> the shared GenerateOutfitsRequest domain
//      contract (domain/contracts/outfits.contracts.ts) -- the same
//      flattening api-outfits-service.ts already does for the HTTP body,
//      replicated here since there's no HTTP round-trip to do it for us.
//   2. LocalOutfitResponse -> the frontend's GenerateOutfitsResponse wire
//      shape, resolving every stored relative image path
//      (lib/images/local-image-store.ts's imageUriFor) to a displayable
//      file:// URI. The reconstruction of input.anchorItems/anchorImage/
//      uploadedAnchorImage into the frontend's full CreateLookInput shape
//      is intentionally NOT duplicated here -- normalizeOutfitResponse
//      (outfits-response-normalizers.ts) already does exactly that from
//      this same flat wire shape for the real API path, so this service
//      reuses it rather than re-deriving the same reconstruction twice.

import { db } from '@/lib/db/client';
import { imageUriFor } from '@/lib/images/local-image-store';
import { recordAiUsage } from '@/lib/ai/usage-tracker';
import {
  generateOutfitsLocally,
  regenerateTierLocally,
  retryOutfitSketch as retryOutfitSketchLocally,
  cancelOutfitSketches as cancelOutfitSketchesLocally,
} from '@/lib/outfits-ai/outfits-generation-service';
import { getSketchJob, getSketchJobState } from '@/lib/closet-ai/closet-sketch-job-registry';
import { inferStylistBriefTierLocally } from '@/lib/outfits-ai/stylist-tier-inference-service';
import {
  findGeneratedOutfit,
  findOutfitHistory,
  deleteOutfit,
  type LocalOutfitResponse,
  type LocalTierRecommendation,
} from '@/lib/db/repositories/outfits.repository';
import type { OutfitsService } from '@/services/outfits/outfits-service';
import type { ApiResponse, GenerateOutfitsRequest, GenerateOutfitsResponse, OutfitHistoryResponse } from '@/types/api';
import { normalizeOutfitResponse } from './outfits-response-normalizers';
import type { GenerateOutfitsRequest as InternalGenerateOutfitsRequest, OutfitTierSlug } from '@/domain/contracts/outfits.contracts';

import { AiRequestError } from '@/lib/ai/ai-request-error';

function ok<T>(data: T): ApiResponse<T> {
  return { success: true, data, error: null };
}

function fail<T>(error: unknown): ApiResponse<T> {
  // WP5: an AiRequestError keeps its own code — the code is what
  // lib/generation-errors.ts classifies on, and the message alone cannot
  // carry it (the parser embeds raw provider text in the message).
  const code = error instanceof AiRequestError ? error.code : 'LOCAL_GENERATION_FAILED';
  return { success: false, data: null, error: { code, message: error instanceof Error ? error.message : 'Outfit generation failed.' } };
}

function toInternalRequest(request: GenerateOutfitsRequest): InternalGenerateOutfitsRequest {
  return {
    requestId: request.requestId,
    stylistId: request.stylistId,
    anchorItems: request.anchorItems.map((item) => ({
      description: item.description,
      imageId: item.uploadedImage?.storageProvider === 'closet-ref' ? undefined : item.uploadedImage?.id,
      imageUrl: item.uploadedImage?.publicUrl,
    })),
    // C04: the internal anchorItems carry no ids (see
    // getNormalizedAnchorItems), so the anchor's closet identity is
    // threaded separately — each anchor's own id plus its uploadedImage
    // id when that image is a closet reference. Draft ids ride along
    // harmlessly; the service intersects with the loaded closet.
    anchorClosetItemIds: request.anchorItems.flatMap((item) => [
      item.id,
      item.uploadedImage?.storageProvider === 'closet-ref' ? item.uploadedImage.id : undefined,
    ]).filter((id): id is string => Boolean(id)),
    anchorItemDescription: request.anchorItemDescription,
    vibeKeywords: request.vibeKeywords?.trim() || undefined,
    anchorImageId: request.uploadedAnchorImage?.storageProvider === 'closet-ref' ? undefined : request.uploadedAnchorImage?.id,
    anchorImageUrl: request.uploadedAnchorImage?.publicUrl,
    photoPending: request.photoPending,
    selectedTiers: request.selectedTiers,
    generateOnlyTier: request.generateOnlyTier,
    weatherContext: request.weatherContext ?? null,
    manualSeason: request.manualSeason ?? undefined,
    includeBag: request.includeBag ?? false,
    includeHat: request.includeHat ?? false,
    closetOnly: request.closetOnly ?? false,
    collectionId: request.collectionId ?? null,
    additionalDetails: request.additionalDetails?.trim() || undefined,
    variantContext: request.variantContext,
    trendiness: request.trendiness,
    fragranceVariety: request.fragranceVariety,
    hemisphere: request.hemisphere,
    region: request.region,
  };
}

function toWireRecommendation(recommendation: LocalTierRecommendation) {
  return {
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
    sketchStatus: recommendation.sketchStatus,
    sketchImageUrl: recommendation.sketchImagePath ? imageUriFor(recommendation.sketchImagePath) : null,
    // P1 decoupling: the registry jobId rides the wire shape so a
    // re-opened/polling screen can re-attach a pending sketch via
    // getOutfitSketch(jobId) instead of orphaning it.
    sketchJobId: recommendation.sketchJobId ?? null,
    // R4-D: the relative key rides along with the resolved URL so saved /
    // week-plan hydration can adopt (and persist) the local pointer instead
    // of re-deriving it — without this, the wire shape drops the key and
    // the storage layer cannot tell a local sketch from a cloud one.
    sketchImagePath: recommendation.sketchImagePath ?? null,
    sketchStorageKey: null,
    sketchMimeType: null,
    sketchErrorMessage: recommendation.sketchErrorMessage ?? null,
    closetItemIds: recommendation.closetItemIds,
    framework: recommendation.framework,
    fragranceRecommendations: recommendation.fragranceRecommendations ?? [],
  };
}

/** Converts the on-device LocalOutfitResponse into the frontend's wire shape, then hands it to normalizeOutfitResponse for the full CreateLookInput reconstruction -- see header comment. */
function toApiResponse(response: LocalOutfitResponse): GenerateOutfitsResponse {
  const wireShape = {
    requestId: response.requestId,
    status: response.status,
    generatedAt: response.generatedAt,
    input: {
      anchorItems: response.input.anchorItems?.map((item) => ({
        description: item.description,
        imageId: item.imagePath ? item.imagePath : undefined,
        imageUrl: item.imagePath ? imageUriFor(item.imagePath) : undefined,
      })),
      anchorItemDescription: response.input.anchorItemDescription,
      vibeKeywords: response.input.vibeKeywords,
      anchorImageId: response.input.anchorImagePath ? response.input.anchorImagePath : null,
      anchorImageUrl: response.input.anchorImagePath ? imageUriFor(response.input.anchorImagePath) : null,
      photoPending: response.input.photoPending,
      selectedTiers: response.input.selectedTiers,
      weatherContext: response.input.weatherContext,
      manualSeason: response.input.manualSeason,
      hemisphere: response.input.hemisphere,
      region: response.input.region,
      includeBag: response.input.includeBag,
      includeHat: response.input.includeHat,
      closetOnly: response.input.closetOnly,
      // C04: generation provenance rides the wire shape so the results
      // screen (and the saved/week-plan rows built from it) can render
      // "From <wardrobe>" and the out-of-collection anchor note.
      collectionId: response.input.collectionId ?? null,
      anchorOutsideCollection: response.input.anchorOutsideCollection ?? false,
      additionalDetails: response.input.additionalDetails,
      trendiness: response.input.trendiness,
      fragranceVariety: response.input.fragranceVariety,
      stylistId: response.input.stylistId,
    },
    recommendations: response.recommendations.map(toWireRecommendation),
  } as unknown as GenerateOutfitsResponse;

  return normalizeOutfitResponse(wireShape);
}

export const localFirstOutfitsService: OutfitsService = {
  async generateOutfits(request, options) {
    try {
      const result = await generateOutfitsLocally(toInternalRequest(request), db, recordAiUsage, options);
      return ok(toApiResponse(result));
    } catch (error) {
      return fail(error);
    }
  },

  async regenerateTier(requestId, tier) {
    try {
      const result = await regenerateTierLocally(requestId, tier as OutfitTierSlug, db, recordAiUsage);
      return ok(toApiResponse(result));
    } catch (error) {
      return fail(error);
    }
  },

  /**
   * P1 decoupling polling entry point: resolves one tier illustration by
   * its sketchJobId from the shared registry — the tiered equivalent of
   * the closet path's getItemSketch. The registry's illustration state
   * is mapped onto the response, so a cancelled job reads 'cancelled'
   * here (the shared closet wire shape has no such status). A jobId with
   * no registry entry (e.g. after an app restart — the registry is
   * session-lived) is NOT_FOUND; the persisted recommendation still
   * carries sketchStatus 'pending' and can be recovered with
   * retryOutfitSketch.
   */
  async getOutfitSketch(jobId) {
    const job = getSketchJob(jobId);
    const state = getSketchJobState(jobId);
    if (!job || !state) return { success: false, data: null, error: { code: 'NOT_FOUND', message: 'Sketch job not found.' } };
    if (state === 'cancelled') return ok({ sketchStatus: 'cancelled' as const, sketchImageUrl: null });
    return ok(job);
  },

  async retryOutfitSketch(requestId, tier) {
    try {
      const result = await retryOutfitSketchLocally(requestId, tier as OutfitTierSlug, db, recordAiUsage);
      return ok(result);
    } catch (error) {
      return fail(error);
    }
  },

  async cancelOutfitSketches(requestId) {
    return ok({ cancelledJobIds: cancelOutfitSketchesLocally(requestId) });
  },

  async getOutfitHistory(params) {
    try {
      const page = params?.page ?? 1;
      const limit = params?.limit ?? 5;
      const { items, total } = await findOutfitHistory({ page, limit }, db);
      const response: OutfitHistoryResponse = {
        items: items.map(toApiResponse),
        total,
        page,
        hasMore: page * limit < total,
      };
      return ok(response);
    } catch (error) {
      return fail(error);
    }
  },

  async deleteOutfitFromHistory(requestId) {
    try {
      const deleted = await deleteOutfit(requestId, db);
      return ok({ deleted });
    } catch (error) {
      return fail(error);
    }
  },

  async getOutfitResult(requestId) {
    try {
      const result = await findGeneratedOutfit(requestId, db);
      if (!result) {
        return { success: false, data: null, error: { code: 'NOT_FOUND', message: 'No outfit request exists for the provided id.' } };
      }
      return ok(toApiResponse(result));
    } catch (error) {
      return fail(error);
    }
  },

  async inferStylistTier(stylistBrief) {
    try {
      const tier = await inferStylistBriefTierLocally(stylistBrief, recordAiUsage);
      return ok({ tier });
    } catch (error) {
      return fail(error);
    }
  },
};
