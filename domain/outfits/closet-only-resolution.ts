// Local-first migration: extracted from
// backend/src/modules/outfits/outfits.service.ts (previously inline,
// ~250 lines) into a shared, generic domain/ module -- same treatment
// domain/closet/closet-outfit-resolution.ts already got for the sibling
// Closet-outfits domain. Pure, zero-DB logic: item selection for
// "Create a Look" closetOnly requests is shortlist-constrained (real,
// formality-appropriate closet items only), not free-invented -- the model
// still makes every styling judgment, it just picks ids from a pre-vetted,
// formality-correct pool instead of describing invented pieces.
//
// Generic over the caller's own closet-item row shape (TItem) so both the
// backend (Prisma rows) and the on-device app (SQLite rows) share one
// implementation instead of two copies that could silently drift apart.

import {
  buildAccessoryShortlist,
  buildFrameworkBreakdown,
  buildOutfitSlotShortlists,
  classifyItemsBySlot,
  fillMissingRequiredSlots,
  normalizeSuitDualRole,
  type BuilderClosetItem,
} from '../closet/closet-outfit-builder.js';
import {
  FORMALITY_RANK,
  resolveGarmentGroup,
  GROUP_TO_SLOTS,
  requiredSlotsForTier,
  TIER_FORMALITY_TARGET,
  type OutfitSlot,
  type TierSlug,
} from '../closet/closet-taxonomy.js';
import type { ClosetOutfitIndexItem, ClosetOutfitSlotShortlists } from '../ai-prompts/closet-outfits.prompts.js';
import type { OutfitTierSlug, OutfitPieceMeta } from '../contracts/outfits.contracts.js';
import type { ClosetOnlyOutfitRecommendation, ClosetOnlyRoleIds } from './outfits.schemas.js';

export type ClosetOnlyItem = BuilderClosetItem & {
  colorFamily?: string | null;
  material?: string | null;
};

function toIndexItem(item: ClosetOnlyItem): ClosetOutfitIndexItem {
  return {
    id: item.id,
    name: item.title,
    category: item.category,
    color_family: item.colorFamily ?? null,
    formality: item.formality ?? null,
    material: item.material ?? null,
  };
}

const TIER_DEFAULT_FORMALITY: Record<string, string> = {
  business: 'Formal',
  'smart-casual': 'Refined Casual',
  casual: 'Casual',
};

// Synthesizes an OutfitPieceDto-shaped object from a real closet item —
// this (not the model) is what determines display_name/metadata for
// closetOnly recommendations, which is what makes phantom pieces (narrated
// text with no backing real item) structurally impossible. Deliberately NOT
// annotated with the OutfitPieceDto return type: that type's `metadata`
// field is nullable (for legacy stored records with no metadata at all,
// per its own doc comment) — a real synthesized piece's metadata is always
// present, and letting the object literal's own (narrower, non-null) type
// infer naturally is what makes this assignable into the zod-schema-
// inferred, non-nullable piece type both callers' response shapes expect.
function synthesizePiece(item: ClosetOnlyItem, tier: OutfitTierSlug) {
  return {
    display_name: item.title,
    metadata: {
      // category/formality are cast here (matching the original backend
      // code's own `as any`) because the closet item row's fields are
      // plain strings at this layer (no stronger enum available from
      // either Prisma or Drizzle's schema) — this is pre-existing
      // pragmatism carried over, not a new type-safety gap introduced by
      // this port.
      category: item.category as any,
      color: item.colorFamily || 'Neutral',
      material: item.material ?? null,
      formality: (item.formality ?? TIER_DEFAULT_FORMALITY[tier] ?? 'Smart Casual') as OutfitPieceMeta['formality'],
      // The real wardrobe id — this piece IS this item. The display layer
      // resolves it by direct id (no fuzzy re-match).
      closetItemId: item.id,
    },
  };
}

export type TierRoleIdSets = { keyPieces: Set<string>; shoes: Set<string>; accessories: Set<string> };

/**
 * Builds this tier's per-slot shortlists, grouped into the three roles the
 * closetOnly schema exposes (keyPieces/shoes/accessories), plus the prompt-
 * ready shortlist block. hat/bag are only offered when the user opted in via
 * includeHat/includeBag (pre-generation checkboxes on Create a Look, not a
 * post-generation toggle).
 */
export function buildTierRoleShortlists<TItem extends ClosetOnlyItem>(params: {
  closetItems: TItem[];
  tier: OutfitTierSlug;
  includeThermalLayer: boolean;
  includeOuterwear: boolean;
  includeHat: boolean;
  includeBag: boolean;
}): { forPrompt: ClosetOutfitSlotShortlists; idSets: TierRoleIdSets } {
  const targetFormalityRank = TIER_FORMALITY_TARGET[params.tier] ?? FORMALITY_RANK['Refined Casual'];
  const shortlists = buildOutfitSlotShortlists({
    closetItems: params.closetItems,
    targetFormalityRank,
    tier: params.tier,
    includeThermalLayer: params.includeThermalLayer,
    includeOuterwear: params.includeOuterwear,
    includeHat: params.includeHat,
    includeBag: params.includeBag,
  });

  const forPrompt: ClosetOutfitSlotShortlists = {};
  const idSets: TierRoleIdSets = { keyPieces: new Set(), shoes: new Set(), accessories: new Set() };
  const accessorySlots = new Set<OutfitSlot>(['watch', 'sunglasses', 'hat', 'bag']);

  for (const slot of Object.keys(shortlists) as OutfitSlot[]) {
    const items = shortlists[slot];
    if (!items?.length) continue;
    forPrompt[slot] = items.map(toIndexItem);
    const ids = items.map((item) => item.id);
    if (slot === 'footwear') ids.forEach((id) => idSets.shoes.add(id));
    else if (accessorySlots.has(slot)) ids.forEach((id) => idSets.accessories.add(id));
    else ids.forEach((id) => idSets.keyPieces.add(id)); // bottoms/primaryTop/secondaryTop/thermalLayer/outerwear
  }

  // "Additional Accessories" — belt/scarf/tie/socks — folded into the same
  // accessories role as watch/sunglasses/hat/bag (the closetOnly schema
  // doesn't split this out into its own field the way trips/closet-outfits do).
  const additionalAccessories = buildAccessoryShortlist(params.closetItems, targetFormalityRank);
  if (additionalAccessories.length) {
    forPrompt.accessory = additionalAccessories.map(toIndexItem);
    additionalAccessories.forEach((item) => idSets.accessories.add(item.id));
  }

  return { forPrompt, idSets };
}

function isSuit(item: ClosetOnlyItem | undefined): boolean {
  return !!item && resolveGarmentGroup(item) === 'suit';
}

const KEY_PIECE_SLOTS: OutfitSlot[] = ['bottoms', 'primaryTop', 'secondaryTop', 'thermalLayer', 'outerwear'];

/**
 * Enforces the outfit framework on the flat keyPieces bucket (which has no
 * per-role schema keys the way trips/closet-outfits' chosenIds map does):
 * classifies each chosen id by the slot its garment group fills, keeps at
 * most one item per slot (a suit wins over an already-placed separate
 * trousers/blazer for bottoms/secondaryTop — one physical piece fills both
 * at once; any other second pick for an already-filled slot is a real model
 * error, not a suit, and is dropped), then force-fills bottoms/primaryTop
 * always and secondaryTop additionally for business if still missing.
 * thermalLayer/outerwear stay independent of the suit and of each other.
 */
function normalizeKeyPieceRoles<TItem extends ClosetOnlyItem>(
  keyPieceIds: string[],
  itemsById: Map<string, TItem>,
  tier: OutfitTierSlug,
  targetFormalityRank: number,
  closetItems: TItem[],
): string[] {
  const items = keyPieceIds.map((id) => itemsById.get(id)).filter((item): item is TItem => Boolean(item));
  const bySlot: Partial<Record<OutfitSlot, TItem>> = {};

  for (const item of items) {
    const group = resolveGarmentGroup(item);
    const slot = group ? GROUP_TO_SLOTS[group]?.[0] : undefined;
    if (!slot || !KEY_PIECE_SLOTS.includes(slot)) continue;
    if (!bySlot[slot] || (isSuit(item) && !isSuit(bySlot[slot]))) {
      bySlot[slot] = item;
    }
  }
  normalizeSuitDualRole(bySlot);

  const requiredSlots = requiredSlotsForTier(tier as TierSlug).filter((slot) => KEY_PIECE_SLOTS.includes(slot));
  fillMissingRequiredSlots({ bySlot, closetItems, requiredSlots, tier: tier as TierSlug, targetFormalityRank });
  normalizeSuitDualRole(bySlot);

  return [...new Set(Object.values(bySlot).map((item) => (item as TItem).id))];
}

// watch/sunglasses live inside the closet-only schema's merged
// accessoryIds bucket (alongside the genuinely-optional hat/bag/belt/
// scarf/tie/socks) rather than as their own schema fields the way
// trips.service.ts/closet-outfits.service.ts expose them. This mechanism
// (requiredSlotsForTier + fillMissingRequiredSlots) backfills any slot
// named here whenever TIER_SLOT_RULES (closet-taxonomy.ts) marks it
// required for the outfit's tier — it does not special-case watch/
// sunglasses itself. F7 (Dec 2026): TIER_SLOT_RULES no longer marks watch/
// sunglasses required for ANY tier (they used to be, unconditionally —
// the same "accessories added regardless of context" defect reported for
// Build-from-closet applied here too, since both pipelines read the same
// TIER_SLOT_RULES table), so requiredAccessorySlots is now always empty
// and this function is a no-op in practice — left in place (not deleted)
// since the mechanism is still correct infrastructure if a future tier
// ever needs a genuinely guaranteed accessory slot again.
const ACCESSORY_REQUIRED_SLOTS: OutfitSlot[] = ['watch', 'sunglasses'];

function fillRequiredAccessorySlots<TItem extends ClosetOnlyItem>(
  accessoryIds: string[],
  idSets: TierRoleIdSets,
  itemsById: Map<string, TItem>,
  tier: OutfitTierSlug,
  targetFormalityRank: number,
): string[] {
  const requiredAccessorySlots = requiredSlotsForTier(tier as TierSlug).filter((slot): slot is OutfitSlot =>
    ACCESSORY_REQUIRED_SLOTS.includes(slot),
  );
  if (requiredAccessorySlots.length === 0) return accessoryIds;

  const bySlot: Partial<Record<OutfitSlot, TItem>> = {};
  for (const id of accessoryIds) {
    const item = itemsById.get(id);
    if (!item) continue;
    const group = resolveGarmentGroup(item);
    const slot = group ? GROUP_TO_SLOTS[group]?.[0] : undefined;
    if (slot && ACCESSORY_REQUIRED_SLOTS.includes(slot)) bySlot[slot] = item;
  }

  const eligibleClosetItems = [...idSets.accessories]
    .map((id) => itemsById.get(id))
    .filter((item): item is TItem => Boolean(item));
  fillMissingRequiredSlots({
    bySlot,
    closetItems: eligibleClosetItems,
    requiredSlots: requiredAccessorySlots,
    tier: tier as TierSlug,
    targetFormalityRank,
  });

  const filledIds = Object.values(bySlot).map((item) => (item as TItem).id);
  return [...new Set([...accessoryIds, ...filledIds])];
}

/**
 * Resolves the model's chosen ids back into real items and synthesizes
 * OutfitPieceDto-shaped pieces — the result converges with the freeform
 * path's shape so downstream mapping/display code needs no changes. Falls
 * back to this tier's own first available id per required role if the
 * model's picks don't validate (never leaves keyPieces/shoes empty), and
 * normalizeKeyPieceRoles enforces one-per-slot + the tier's required roles.
 * fillRequiredAccessorySlots would backfill watch/sunglasses the same way
 * if TIER_SLOT_RULES ever marked either required again (F7: neither is,
 * for any tier, today) — hat/bag/belt/scarf/tie/socks stay purely optional
 * either way.
 */
// Deliberately not given an explicit return type annotation -- see
// synthesizePiece's own comment for why: an annotation naming OutfitPieceDto
// (contracts.ts's nullable-metadata type, kept for legacy stored records)
// would widen keyPieces/shoes/accessories away from the actual, narrower,
// always-non-null object literal shape this function really returns, which
// is what both callers' zod-schema-inferred response shapes require.
export function resolveClosetOnlyRecommendation<TItem extends ClosetOnlyItem>(
  recommendation: ClosetOnlyOutfitRecommendation,
  idSets: TierRoleIdSets,
  itemsById: Map<string, TItem>,
  closetItems: TItem[],
) {
  const resolveRole = (ids: string[], validIds: Set<string>, required: boolean): string[] => {
    const valid = ids.filter((id) => validIds.has(id) && itemsById.has(id));
    if (valid.length > 0) return valid;
    if (required && validIds.size > 0) return [[...validIds][0]!];
    return [];
  };

  const targetFormalityRank = TIER_FORMALITY_TARGET[recommendation.tier] ?? FORMALITY_RANK['Refined Casual'];
  const keyPieceIds = normalizeKeyPieceRoles(
    resolveRole(recommendation.keyPieceIds, idSets.keyPieces, true),
    itemsById,
    recommendation.tier,
    targetFormalityRank,
    closetItems,
  );
  const shoeIds = resolveRole(recommendation.shoeIds, idSets.shoes, true);
  const rawAccessoryIds = resolveRole(recommendation.accessoryIds, idSets.accessories, false);
  const accessoryIds = fillRequiredAccessorySlots(rawAccessoryIds, idSets, itemsById, recommendation.tier, targetFormalityRank);
  const closetItemIds = [...keyPieceIds, ...shoeIds, ...accessoryIds];
  const { bySlot: framedBySlot, accessoryItems: framedAccessoryItems } = classifyItemsBySlot(closetItemIds, itemsById);

  return {
    tier: recommendation.tier,
    title: recommendation.title,
    anchorItem: recommendation.anchorItem,
    keyPieces: keyPieceIds.map((id) => synthesizePiece(itemsById.get(id)!, recommendation.tier)),
    shoes: shoeIds.map((id) => synthesizePiece(itemsById.get(id)!, recommendation.tier)),
    accessories: accessoryIds.map((id) => synthesizePiece(itemsById.get(id)!, recommendation.tier)),
    fitNotes: recommendation.fitNotes,
    whyItWorks: recommendation.whyItWorks,
    stylingDirection: recommendation.stylingDirection,
    detailNotes: recommendation.detailNotes,
    closetItemIds,
    framework: buildFrameworkBreakdown({ tier: recommendation.tier as unknown as TierSlug, bySlot: framedBySlot, accessoryItems: framedAccessoryItems }),
    primaryVibe: recommendation.primaryVibe,
  };
}

export type { ClosetOnlyRoleIds };
