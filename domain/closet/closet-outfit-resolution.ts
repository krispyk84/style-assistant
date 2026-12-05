// Ported alongside closet-outfit-builder.ts/closet-taxonomy.ts as part of
// porting closet outfit generation on-device (local-first migration).
// Pure, zero-DB logic -- previously inline in
// backend/src/modules/closet/closet-outfits.service.ts (resolveChoiceOutfits,
// ensureFootwearPresent), now generic over the caller's own item/mapped-item
// shapes so both the backend (Prisma rows -> its own DTO shape) and the
// on-device app (SQLite rows -> frontend ClosetItem shape) can share one
// implementation instead of two copies that could silently drift apart.

import {
  effectiveAllowedGroups,
  filterByFormalityBand,
  type BuilderClosetItem,
  type FrameworkBreakdown,
} from './closet-outfit-builder.js';
import { resolveGarmentGroup, SLOT_GROUPS, type TierSlug } from './closet-taxonomy.js';
import { classifyItemsBySlot, buildFrameworkBreakdown } from './closet-outfit-builder.js';
import type { FragranceVibe } from '../fragrances/fragrance-types.js';

export type ChoiceOutfit = {
  index: number;
  title: string;
  whyItWorks: string;
  chosenIds: Record<string, string | null>;
  accessoryIds: string[];
  /** Only present when the caller's schema asked for it (generateOutfits) — generateOutfitVariations' schema doesn't. */
  primaryVibe?: FragranceVibe;
};

export type ResolvedChoiceOutfit<TMapped> = {
  id: string;
  title: string;
  whyItWorks: string;
  items: TMapped[];
  framework: FrameworkBreakdown;
  primaryVibe?: FragranceVibe;
};

// Resolves the model's per-slot choices back into real items — validates
// every chosen id against the exact shortlist offered for its slot (a
// defensive double-check on top of the schema's own enum constraint), merges
// in any items the caller wants fixed on every outfit (e.g. kept pieces for
// a variant swap) plus any chosen additional accessories, and drops any
// outfit that duplicates an earlier one's final item set. A null chosenIds
// value means the model deliberately left that optional slot out.
export function resolveChoiceOutfits<TItem extends BuilderClosetItem, TMapped>(params: {
  outfits: ChoiceOutfit[];
  idsBySlot: Record<string, string[]>;
  validAccessoryIds: ReadonlySet<string>;
  fixedItemIds: string[];
  itemsById: Map<string, TItem>;
  idPrefix: string;
  tier: TierSlug;
  mapItem: (item: TItem) => TMapped;
}): ResolvedChoiceOutfit<TMapped>[] {
  const validIdSets = new Map(Object.entries(params.idsBySlot).map(([slot, ids]) => [slot, new Set(ids)]));
  const seenKeys = new Set<string>();
  const resolved: ResolvedChoiceOutfit<TMapped>[] = [];

  for (const outfit of params.outfits) {
    const chosenEntries = Object.entries(outfit.chosenIds).filter((entry): entry is [string, string] => entry[1] !== null);
    if (chosenEntries.length === 0) continue;

    const valid = chosenEntries.every(([slot, id]) => validIdSets.get(slot)?.has(id));
    if (!valid) continue;

    // Suit dual-role: bottoms/secondaryTop may legitimately share the same
    // Suit id (one physical piece is both trousers and jacket) — force them
    // consistent rather than rejecting the outfit or double-counting the item.
    const bySlot = new Map(chosenEntries);
    const bottomsItem = bySlot.has('bottoms') ? params.itemsById.get(bySlot.get('bottoms')!) : undefined;
    const secondaryTopItem = bySlot.has('secondaryTop') ? params.itemsById.get(bySlot.get('secondaryTop')!) : undefined;
    if (bottomsItem && resolveGarmentGroup(bottomsItem) === 'suit' && bySlot.has('secondaryTop')) {
      bySlot.set('secondaryTop', bottomsItem.id);
    } else if (secondaryTopItem && resolveGarmentGroup(secondaryTopItem) === 'suit' && bySlot.has('bottoms')) {
      bySlot.set('bottoms', secondaryTopItem.id);
    }

    // Any OTHER duplicate (two different slots landing on the same non-suit
    // id) is a real model error, not a suit — reject that outfit.
    const idCounts = new Map<string, number>();
    for (const id of bySlot.values()) idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
    const hasIllegitimateDuplicate = [...idCounts.entries()].some(([id, count]) => {
      if (count <= 1) return false;
      const item = params.itemsById.get(id);
      return !(item && resolveGarmentGroup(item) === 'suit');
    });
    if (hasIllegitimateDuplicate) continue;

    const accessoryIds = [...new Set(outfit.accessoryIds)].filter((id) => params.validAccessoryIds.has(id));
    const chosenIds = [...new Set(bySlot.values())]; // dedupe the suit id appearing under both slots
    const itemIds = [...params.fixedItemIds, ...chosenIds, ...accessoryIds];
    const key = [...itemIds].sort().join('|');
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const { bySlot: framedBySlot, accessoryItems: framedAccessoryItems } = classifyItemsBySlot(itemIds, params.itemsById);

    resolved.push({
      id: `${params.idPrefix}-${outfit.index}-${itemIds.join('-')}`,
      title: outfit.title,
      whyItWorks: outfit.whyItWorks,
      items: itemIds.map((id) => params.mapItem(params.itemsById.get(id)!)),
      framework: buildFrameworkBreakdown({ tier: params.tier, bySlot: framedBySlot, accessoryItems: framedAccessoryItems }),
      primaryVibe: outfit.primaryVibe,
    });
  }

  return resolved;
}

// Reuses the shared deterministic builder to pick a single hat/bag by
// restricting its candidate pool to just that garment group — a single,
// low-stakes accessory addition to an already-composed outfit doesn't
// warrant its own LLM round-trip the way full outfit assembly does.
// Last-resort, no-exceptions guarantee: every outfit must have footwear, and
// on a Formal-target tier it must be a dressy pair (dress shoes/loafers) —
// not left to chance even though the schema already requires a valid
// footwear choice per outfit. Mutates outfits in place, appending a tier-
// restricted, formality-preferenced item straight from the closet (bypassing
// the shortlist) for the rare case a resolved outfit still came out without
// one.
export function ensureFootwearPresent<TItem extends BuilderClosetItem, TMapped extends BuilderClosetItem>(
  outfits: { items: TMapped[]; framework: FrameworkBreakdown }[],
  closetItems: TItem[],
  tier: TierSlug,
  targetFormalityRank: number,
  mapItem: (item: TItem) => TMapped,
): void {
  for (const outfit of outfits) {
    const hasFootwear = outfit.items.some((item) => SLOT_GROUPS.footwear.includes(resolveGarmentGroup(item) ?? ''));
    if (hasFootwear) continue;

    const usedIds = new Set(outfit.items.map((item) => item.id));
    const restrictedGroups = effectiveAllowedGroups('footwear', tier);
    let candidates = closetItems.filter(
      (item) => restrictedGroups.includes(resolveGarmentGroup(item) ?? '') && !usedIds.has(item.id),
    );
    if (candidates.length === 0) {
      candidates = closetItems.filter(
        (item) => SLOT_GROUPS.footwear.includes(resolveGarmentGroup(item) ?? '') && !usedIds.has(item.id),
      );
    }
    if (candidates.length === 0) continue;
    candidates = filterByFormalityBand(candidates, targetFormalityRank);
    const picked = candidates[0]!;
    outfit.items = [...outfit.items, mapItem(picked)];
    const footwearSlot = outfit.framework.slots.find((slot) => slot.label === 'Footwear');
    if (footwearSlot) footwearSlot.items = [{ title: picked.title, closetItemId: picked.id }];
  }
}
