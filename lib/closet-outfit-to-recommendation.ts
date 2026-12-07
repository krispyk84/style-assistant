import { CLOSET_ACCESSORY_CATEGORIES, CLOSET_FOOTWEAR_CATEGORIES } from '@/lib/outfit-utils';
import type { ClosetGeneratedOutfit } from '@/types/api';
import type { ClosetItem } from '@/types/closet';
import type { LookRecommendation, LookTierSlug, OutfitPiece, OutfitPieceCategory, OutfitPieceFormality } from '@/types/look-request';

// ── Build-from-closet → canonical LookRecommendation adapter ────────────────
//
// DESIGN.md's "The Wardrobe Edit" — Build from closet retires its own
// separate ClosetOutfitCard/ClosetOutfitDetailModal and renders through the
// SAME canonical LookResultCardView every other creation method uses. Every
// ClosetGeneratedOutfit.items entry is already a real, resolved ClosetItem
// (not an AI-invented description needing fuzzy matching), so this adapter
// sets `closetItemIds` on the synthesized recommendation — the exact signal
// buildLabeledPieces()/PiecesGrid already use to render a piece as a direct
// wardrobe reference with no "Best closet match"/"No closet match" caption
// (see look-result-card-helpers.ts, domain/outfits/closet-only-resolution.ts
// for the precedent this mirrors on the "Style a piece / closet only" path).
//
// Role classification (keyPieces/shoes/accessories) reuses the EXACT same
// CLOSET_FOOTWEAR_CATEGORIES/CLOSET_ACCESSORY_CATEGORIES sets
// buildSecondOpinionSubjectFromClosetOutfit already uses, so "what counts as
// a shoe vs. an accessory" can't silently drift between the two call sites.

// Mirrors domain/outfits/closet-only-resolution.ts's own synthesizePiece —
// category/formality are cast here because a real closet item's fields are
// plain strings at this layer (no stronger enum shared between ClosetItem
// and OutfitPieceCategory), the same pragmatism that file's own comment
// documents.
function synthesizePiece(item: ClosetItem): OutfitPiece {
  return {
    display_name: item.title,
    metadata: {
      category: item.category as OutfitPieceCategory,
      color: item.primaryColor || item.colorFamily || 'Neutral',
      material: item.material ?? null,
      formality: (item.formality as OutfitPieceFormality) || 'Smart Casual',
    },
  };
}

export function buildLookRecommendationFromClosetOutfit(
  outfit: ClosetGeneratedOutfit,
  tier: LookTierSlug,
): LookRecommendation {
  const shoes = outfit.items.filter((item) => CLOSET_FOOTWEAR_CATEGORIES.has(item.category));
  const accessories = outfit.items.filter((item) => CLOSET_ACCESSORY_CATEGORIES.has(item.category));
  const keyPieces = outfit.items.filter(
    (item) => !CLOSET_FOOTWEAR_CATEGORIES.has(item.category) && !CLOSET_ACCESSORY_CATEGORIES.has(item.category),
  );

  // No single "starting piece" concept exists for a from-scratch closet
  // outfit the way an anchor-driven look has one — the most visually
  // defining key piece (first non-footwear/accessory item) stands in, so
  // the editorial title/"Starting Piece" row still have something concrete
  // to show rather than a generic fallback.
  const anchorItem = keyPieces[0]?.title ?? outfit.items[0]?.title ?? outfit.title;

  return {
    tier,
    title: outfit.title,
    anchorItem,
    keyPieces: keyPieces.map(synthesizePiece),
    shoes: shoes.map(synthesizePiece),
    accessories: accessories.map(synthesizePiece),
    fitNotes: [],
    whyItWorks: outfit.whyItWorks,
    stylingDirection: '',
    detailNotes: [],
    sketchStatus: outfit.sketchStatus,
    sketchImageUrl: outfit.sketchImageUrl,
    closetItemIds: outfit.items.map((item) => item.id),
    framework: outfit.framework,
    fragranceRecommendations: outfit.fragranceRecommendations,
  };
}
