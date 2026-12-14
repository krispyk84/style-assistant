import type { Href } from 'expo-router';

import { type CreateLookInput, type LookRecommendation, type LookTierSlug, LOOK_TIER_OPTIONS } from '@/types/look-request';
import type { WeatherSeason } from '@/types/weather';
import type { LookRouteParams } from './look-route-params';
import { encodeLookDetailContext, type LookDetailContext } from './look-detail-actions';
import {
  encodeList,
  encodePieceList,
  serializeAnchorItems,
  parseAnchorItems,
  parseUploadedAnchorImage,
  parseWeatherContext,
} from './look-route-serializers';

export type { LookRouteParams };
export { parseLookRecommendation } from './look-route-serializers';

export function parseLookInput(params: LookRouteParams): CreateLookInput | null {
  const selectedTiers = (params.tiers?.split(',') ?? []).filter((tier): tier is LookTierSlug =>
    LOOK_TIER_OPTIONS.includes(tier as LookTierSlug)
  );

  if (!selectedTiers.length) {
    return null;
  }

  const anchorItems = parseAnchorItems(params);
  const primaryAnchorItem = anchorItems[0] ?? null;

  return {
    anchorItems,
    anchorItemDescription:
      params.anchorItemDescription ??
      anchorItems
        .map((item) => item.description.trim())
        .filter(Boolean)
        .join(' • '),
    vibeKeywords: params.vibeKeywords ?? '',
    photoPending: params.photoPending === 'true',
    selectedTiers,
    weatherContext: parseWeatherContext(params),
    manualSeason: params.manualSeason && ['winter', 'spring', 'summer', 'fall'].includes(params.manualSeason)
      ? params.manualSeason as WeatherSeason
      : null,
    uploadedAnchorImage: primaryAnchorItem?.uploadedImage ?? parseUploadedAnchorImage(params),
    anchorImage: primaryAnchorItem?.image ?? null,
    includeBag: params.includeBag === 'true',
    includeHat: params.includeHat === 'true',
    closetOnly: params.closetOnly === 'true',
    collectionId: params.collectionId ?? null,
    additionalDetails: params.additionalDetails ?? '',
    stylistId: params.stylistId === 'vittorio' || params.stylistId === 'alessandra' ? params.stylistId : undefined,
  };
}

export function buildLookRouteParams(requestId: string, input: CreateLookInput) {
  return {
    requestId,
    anchorItems: serializeAnchorItems(input.anchorItems),
    anchorItemDescription: input.anchorItemDescription,
    vibeKeywords: input.vibeKeywords,
    photoPending: String(input.photoPending),
    tiers: input.selectedTiers.join(','),
    anchorImageUri: input.anchorImage?.uri,
    anchorImageWidth: input.anchorImage?.width ? String(input.anchorImage.width) : undefined,
    anchorImageHeight: input.anchorImage?.height ? String(input.anchorImage.height) : undefined,
    anchorImageFileName: input.anchorImage?.fileName ?? undefined,
    anchorImageMimeType: input.anchorImage?.mimeType ?? undefined,
    uploadedAnchorImageId: input.uploadedAnchorImage?.id,
    uploadedAnchorImageCategory: input.uploadedAnchorImage?.category,
    uploadedAnchorImageStorageProvider: input.uploadedAnchorImage?.storageProvider,
    uploadedAnchorImageStorageKey: input.uploadedAnchorImage?.storageKey,
    uploadedAnchorImagePublicUrl: input.uploadedAnchorImage?.publicUrl,
    uploadedAnchorImageOriginalFilename: input.uploadedAnchorImage?.originalFilename ?? undefined,
    uploadedAnchorImageSizeBytes: input.uploadedAnchorImage?.sizeBytes ? String(input.uploadedAnchorImage.sizeBytes) : undefined,
    weatherTemperatureC: input.weatherContext ? String(input.weatherContext.temperatureC) : undefined,
    weatherApparentTemperatureC: input.weatherContext ? String(input.weatherContext.apparentTemperatureC) : undefined,
    weatherCode: input.weatherContext ? String(input.weatherContext.weatherCode) : undefined,
    weatherSeason: input.weatherContext?.season,
    weatherSummary: input.weatherContext?.summary,
    weatherStylingHint: input.weatherContext?.stylingHint,
    weatherLocationLabel: input.weatherContext?.locationLabel ?? undefined,
    weatherFetchedAt: input.weatherContext?.fetchedAt,
    weatherHemisphere: input.weatherContext?.hemisphere ?? undefined,
    weatherCountryCode: input.weatherContext?.countryCode ?? undefined,
    manualSeason: input.manualSeason ?? undefined,
    includeBag: input.includeBag ? 'true' : undefined,
    includeHat: input.includeHat ? 'true' : undefined,
    closetOnly: input.closetOnly ? 'true' : undefined,
    collectionId: input.collectionId ?? undefined,
    additionalDetails: input.additionalDetails?.trim() || undefined,
    stylistId: input.stylistId,
  };
}

export function buildTierHref(
  tier: LookTierSlug,
  requestId: string,
  input: CreateLookInput,
  recommendation: LookRecommendation,
  /**
   * Opt-in (Package 07, D04): only the Looks collections pass this, so the
   * detail can offer state-appropriate actions. Week and Home omit it and
   * their route params are byte-for-byte unchanged.
   */
  detailContext?: LookDetailContext
): Href {
  return {
    pathname: '/tier/[tier]',
    params: {
      tier,
      ...buildLookRouteParams(requestId, input),
      ...encodeLookDetailContext(detailContext),
      recommendationTitle: recommendation.title,
      recommendationAnchorItem: recommendation.anchorItem,
      recommendationKeyPieces: encodePieceList(recommendation.keyPieces),
      recommendationShoes: encodePieceList(recommendation.shoes),
      recommendationAccessories: encodePieceList(recommendation.accessories),
      recommendationFitNotes: encodeList(recommendation.fitNotes),
      recommendationWhyItWorks: recommendation.whyItWorks,
      recommendationStylingDirection: recommendation.stylingDirection,
      recommendationDetailNotes: encodeList(recommendation.detailNotes),
      recommendationSketchStatus: recommendation.sketchStatus,
      recommendationSketchImageUrl: recommendation.sketchImageUrl ?? undefined,
      recommendationSketchStorageKey: recommendation.sketchStorageKey ?? undefined,
      recommendationSketchMimeType: recommendation.sketchMimeType ?? undefined,
    },
  };
}

/**
 * The "Check Look" button on a freshly generated result skips the tier-detail
 * screen entirely and goes straight to the selfie-check flow — the tier-detail
 * screen ("Check recommended pieces") stays reachable from saved/week outfit
 * cards, which use buildTierHref directly instead of this.
 */
export function buildSelfieReviewHref(
  requestId: string,
  recommendation: LookRecommendation,
  anchorItemDescription?: string
): Href {
  return {
    pathname: '/selfie-review',
    params: {
      requestId,
      tier: recommendation.tier,
      outfitTitle: recommendation.title,
      anchorItemDescription,
    },
  };
}

export function buildLookResultsHref(requestId: string, input: CreateLookInput): Href {
  return {
    pathname: '/results/[requestId]',
    params: buildLookRouteParams(requestId, input),
  };
}

/**
 * Builds the additional variant requestIds for a same-tier multi-look brief.
 * lookCount===1 returns []. Single source of truth for the suffix scheme so the
 * form, review screen, and results screen all agree on the same IDs.
 */
export function buildVariantRequestIds(primaryRequestId: string, lookCount: number): string[] {
  const clamped = Math.max(1, Math.min(3, Math.floor(lookCount)));
  const ids: string[] = [];
  for (let i = 1; i < clamped; i += 1) {
    ids.push(`${primaryRequestId}-v${i + 1}`);
  }
  return ids;
}

export function parseLookCount(value: string | undefined | null): number {
  const n = Number(value ?? '1');
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(3, Math.floor(n));
}

export function parseVariantRequestIds(value: string | undefined | null): string[] {
  if (!value) return [];
  return value
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
}

/**
 * "Build around this" (Closet Item Detail's primary action and the closet
 * tile's long-press menu, Project Swiss Package 05 — #43): opens the Style a
 * piece CONFIGURATION with the closet item pre-filled as its starting piece.
 * Never a generation route — the brief is reviewed and submitted by the
 * user (D01). One builder so both entry points carry identical params.
 */
export function buildAroundClosetItemRoute(item: {
  id: string;
  title: string;
  sketchImageUrl?: string | null;
  uploadedImageUrl?: string | null;
  fitStatus?: string | null;
}) {
  return {
    pathname: '/create-look' as const,
    params: {
      closetItemId: item.id,
      closetItemTitle: item.title,
      closetItemImageUrl: item.sketchImageUrl ?? item.uploadedImageUrl ?? '',
      closetItemFitStatus: item.fitStatus ?? undefined,
    },
  };
}
