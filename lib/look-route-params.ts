/**
 * URL route parameter shape for the look generation and results screens.
 * All fields are string | undefined because expo-router serialises every
 * route param as a URL string.
 */
export type LookRouteParams = {
  anchorItems?: string;
  anchorItemDescription?: string;
  vibeKeywords?: string;
  photoPending?: string;
  tiers?: string;
  anchorImageUri?: string;
  anchorImageWidth?: string;
  anchorImageHeight?: string;
  anchorImageFileName?: string;
  anchorImageMimeType?: string;
  uploadedAnchorImageId?: string;
  uploadedAnchorImageCategory?: string;
  uploadedAnchorImageStorageProvider?: string;
  uploadedAnchorImageStorageKey?: string;
  uploadedAnchorImagePublicUrl?: string;
  uploadedAnchorImageOriginalFilename?: string;
  uploadedAnchorImageSizeBytes?: string;
  recommendationTitle?: string;
  recommendationAnchorItem?: string;
  recommendationKeyPieces?: string;
  recommendationShoes?: string;
  recommendationAccessories?: string;
  recommendationFitNotes?: string;
  recommendationWhyItWorks?: string;
  recommendationStylingDirection?: string;
  recommendationDetailNotes?: string;
  recommendationSketchStatus?: string;
  recommendationSketchImageUrl?: string;
  recommendationSketchStorageKey?: string;
  recommendationSketchMimeType?: string;
  weatherTemperatureC?: string;
  weatherApparentTemperatureC?: string;
  weatherCode?: string;
  weatherSeason?: string;
  weatherSummary?: string;
  weatherStylingHint?: string;
  weatherLocationLabel?: string;
  weatherFetchedAt?: string;
  weatherHemisphere?: string;
  weatherCountryCode?: string;
  addAnchorToCloset?: string;
  manualSeason?: string;
  includeBag?: string;
  includeHat?: string;
  closetOnly?: string;
  /** Wardrobe (collection) id the generation is constrained to (C04) — a wardrobe id, never a name. Absent means All my closet. */
  collectionId?: string;
  additionalDetails?: string;
  /** Set only by the "Ask a Stylist" flow. */
  stylistId?: string;
  /** Comma-separated additional requestIds for same-tier variations (variation 2..N, base is the URL). */
  variantRequestIds?: string;
  /** Total number of looks the user requested ("1" | "2" | "3"). Default "1". */
  lookCount?: string;
  /** Set only when Outfit Details is opened from a Looks collection: 'favourite' | 'history' (lib/look-detail-actions.ts). */
  lookSource?: string;
  /** The saved favourite's own id — set only with lookSource 'favourite', so removal targets exactly the tapped look. */
  savedOutfitId?: string;
};
