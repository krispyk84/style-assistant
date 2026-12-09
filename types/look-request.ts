import type { ClosetItemFitStatus } from '@/types/closet';
import type { LocalImageAsset, UploadedImageAsset } from '@/types/media';
import type { WeatherContext, WeatherSeason } from '@/types/weather';
import type { OutfitFrameworkDisplay } from '@/types/api';
import type { FragranceRecommendationDto } from '@/types/fragrance';

export const LOOK_TIER_OPTIONS = ['business', 'smart-casual', 'casual'] as const;

export type LookTierSlug = (typeof LOOK_TIER_OPTIONS)[number];

/** Virtual stylist persona for the conversational "Ask a Stylist" flow. Re-exported from lib/stylists.ts, which also carries display data (name, keywords, avatar). */
export type StylistId = 'vittorio' | 'alessandra';

// ── Outfit piece taxonomy ──────────────────────────────────────────────────────

/**
 * Canonical set of outfit piece categories.
 * These map directly to closet item categories so the matching pipeline
 * can use an exact-category gate instead of inferring types from free text.
 *
 * Added: Suit, Shorts (both well-represented in the existing closet system).
 * Deferred: Jewelry (not in closet), Headwear (use Scarf; Hat exists in closet
 *   but is rarely a headline recommendation piece).
 */
export const OUTFIT_PIECE_CATEGORIES = [
  'Bag', 'Belt', 'Blazer', 'Boots', 'Cardigan', 'Coat', 'Denim', 'Gloves',
  'Hat', 'Hoodie', 'Knitwear', 'Loafers', 'Outerwear', 'Overshirt', 'Polo', 'Scarf',
  'Shirt', 'Shoes', 'Shorts', 'Sneakers', 'Socks', 'Suit', 'Sunglasses', 'Sweatpants',
  'Sweatshirt', 'Swim Shirt', 'Swimming Shorts', 'T-Shirt', 'Tank Top', 'Tie', 'Trousers',
  'Vest', 'Watch',
] as const;

export type OutfitPieceCategory = (typeof OUTFIT_PIECE_CATEGORIES)[number];
export type OutfitPieceFormality = 'Casual' | 'Smart Casual' | 'Refined Casual' | 'Formal';

export type OutfitPieceMeta = {
  category: OutfitPieceCategory;
  color: string;
  material?: string | null;
  formality: OutfitPieceFormality;
  /**
   * The real wardrobe item id this piece IS, when the piece was synthesized
   * from a resolved ClosetItem (closet-only generation, Build from closet)
   * — never a fuzzy-match guess. Lets the display layer resolve the piece
   * by direct id instead of re-matching by title. Absent for free-text AI
   * pieces, which keep fuzzy matching.
   */
  closetItemId?: string | null;
};

export type OutfitPiece = {
  /** Human-readable display text shown in the UI. */
  display_name: string;
  /**
   * Structured matching metadata. null for pieces generated before the
   * structured-output upgrade — text-based matching is used as fallback.
   */
  metadata: OutfitPieceMeta | null;
};

/** Normalises a value that may be a legacy plain string or a structured OutfitPiece. */
export function normalizePiece(piece: OutfitPiece | string): OutfitPiece {
  if (typeof piece === 'string') return { display_name: piece, metadata: null };
  return piece;
}

/**
 * Maps an OutfitPieceCategory to the closet item category strings that should
 * be treated as equivalent for matching. Covers legacy category names that may
 * exist in stored closet items (e.g. "Jacket" predates "Outerwear").
 */
export const OUTFIT_TO_CLOSET_CATEGORY_MAP: Readonly<Record<OutfitPieceCategory, readonly string[]>> = {
  Bag:               ['Bag'],
  Belt:              ['Belt'],
  Blazer:            ['Blazer', 'Sports Jacket'],
  Boots:             ['Boots'],
  Cardigan:          ['Cardigan'],
  Coat:              ['Coat'],
  Denim:             ['Denim'],
  Gloves:            ['Gloves'],
  Hat:               ['Hat'],
  Hoodie:            ['Hoodie'],
  Knitwear:          ['Knitwear'],
  Loafers:           ['Loafers'],
  Outerwear:         ['Outerwear', 'Jacket'],
  Overshirt:         ['Overshirt'],
  Polo:              ['Polo'],
  Scarf:             ['Scarf'],
  Shirt:             ['Shirt'],
  Shoes:             ['Shoes'],
  Shorts:            ['Shorts'],
  Sneakers:          ['Sneakers'],
  Socks:             ['Socks'],
  Suit:              ['Suit'],
  Sunglasses:        ['Sunglasses'],
  Sweatpants:        ['Sweatpants'],
  Sweatshirt:        ['Sweatshirt'],
  'Swim Shirt':      ['Swim Shirt'],
  'Swimming Shorts': ['Swimming Shorts', 'Shorts'],
  'T-Shirt':         ['T-Shirt'],
  'Tank Top':        ['Tank Top'],
  Tie:               ['Tie'],
  Trousers:          ['Trousers'],
  Vest:              ['Vest'],
  Watch:             ['Watch'],
};

// ── Look input / recommendation types ─────────────────────────────────────────

export type LookAnchorItem = {
  id: string;
  description: string;
  image: LocalImageAsset | null;
  uploadedImage: UploadedImageAsset | null;
  fitStatus?: ClosetItemFitStatus;
  /** Set only when this piece was selected from the closet (a real, owned garment) — shown alongside its name in the Starting Pieces grid. */
  brand?: string;
};

export type CreateLookInput = {
  anchorItems: LookAnchorItem[];
  anchorItemDescription: string;
  vibeKeywords?: string;
  anchorImage: LocalImageAsset | null;
  uploadedAnchorImage: UploadedImageAsset | null;
  photoPending: boolean;
  selectedTiers: LookTierSlug[];
  weatherContext?: WeatherContext | null;
  /** Season explicitly selected by the user in the create-look form. Takes precedence over weather-derived season in prompt logic. */
  manualSeason?: WeatherSeason | null;
  /** User opted to have an outfit-appropriate bag included in the generated look. */
  includeBag?: boolean;
  /** User opted to have an outfit-appropriate hat included in the generated look. */
  includeHat?: boolean;
  /** Freeform additional guidance to steer the outfit (e.g. "lean tonal", "need to bike there"). */
  additionalDetails?: string;
  /**
   * Outfit trendiness 0–100 from app settings (lower = safer/classic, higher = trendier).
   * Read at request time; not user-specified per look.
   */
  trendiness?: number;
  /**
   * Fragrance best-fit ↔ variety 0–100 from app settings (0 = always the
   * single best-matching fragrance, 100 = widest rotation among strong fits).
   * Read at request time; not user-specified per look.
   */
  fragranceVariety?: number;
  /** User opted to constrain every recommendation to real items already in their closet. */
  closetOnly?: boolean;
  /**
   * Wardrobe (collection) the generation is constrained to — "Use pieces
   * from" (C04). Null/absent means All my closet. A collectionId implies
   * closetOnly; the form turns closetOnly on when a wardrobe is picked.
   * Recorded here so saved outfits and week-plan rows carry their
   * generation provenance (SavedOutfit.input / WeekPlannedOutfit.input).
   */
  collectionId?: string | null;
  /**
   * Response-only provenance (C04): true when the starting piece was a
   * closet item outside the chosen wardrobe and was allowed as an explicit
   * exception — complements still came from inside the wardrobe. Set by
   * the generation service on the stored response; never set by a form.
   */
  anchorOutsideCollection?: boolean;
  /** Set only by the "Ask a Stylist" conversational flow — absent for the original structured-form flow. */
  stylistId?: StylistId;
};

export type LookTierDefinition = {
  slug: LookTierSlug;
  label: string;
  shortDescription: string;
  positioning: string;
  bestFor: string[];
  palette: string[];
};

export type LookRecommendation = {
  tier: LookTierSlug;
  title: string;
  anchorItem: string;
  keyPieces: OutfitPiece[];
  shoes: OutfitPiece[];
  accessories: OutfitPiece[];
  fitNotes: string[];
  whyItWorks: string;
  stylingDirection: string;
  detailNotes: string[];
  sketchStatus?: 'pending' | 'ready' | 'failed';
  sketchImageUrl?: string | null;
  /**
   * Corrective Pass Phase 2 (P1 decoupling): the sketch job this
   * recommendation's illustration is registered under in the shared
   * sketch-job registry. Persisted with the recommendation so a pending
   * sketch survives remount and a re-opened/polling screen can re-attach
   * it via getOutfitSketch(jobId) instead of orphaning it. Absent/null for
   * recommendations generated before this field existed.
   */
  sketchJobId?: string | null;
  /**
   * Relative local-image-store key (e.g. `tier-sketch/<requestId>-<tier>-<variantIndex>.jpg`)
   * when the sketch was generated on-device — resolved to a file:// URI at read time
   * (lib/outfit-sketch-url.ts). Absent/null for legacy cloud sketches, which only ever
   * had sketchImageUrl. Saved/week-plan rows persist this so a local sketch is never
   * overwritten with the backend tier-sketch route (R4-D).
   */
  sketchImagePath?: string | null;
  sketchStorageKey?: string | null;
  sketchMimeType?: string | null;
  /** Set only when sketchStatus is 'failed' -- the real underlying failure reason, surfaced in the UI instead of a generic message. */
  sketchErrorMessage?: string | null;
  /** Set only when the request was closetOnly — real closet item ids this recommendation's pieces resolve to. */
  closetItemIds?: string[];
  /** Set only when the request was closetOnly — the enforced framework's slot breakdown. */
  framework?: OutfitFrameworkDisplay;
  /** Additive, optional — up to 3, ranked best-first; empty/absent whenever the user owns no eligible fragrances. */
  fragranceRecommendations?: FragranceRecommendationDto[];
};

export type LookRequestResponse = {
  requestId: string;
  status: 'completed';
  generatedAt: string;
  input: CreateLookInput;
  recommendations: LookRecommendation[];
};
