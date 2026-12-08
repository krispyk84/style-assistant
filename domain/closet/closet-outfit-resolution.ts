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
import {
  GROUP_TO_SLOTS,
  requiredSlotsForTier,
  resolveGarmentGroup,
  SLOT_GROUPS,
  type OutfitSlot,
  type TierSlug,
} from './closet-taxonomy.js';
import { buildFrameworkBreakdown } from './closet-outfit-builder.js';
import type { FragranceVibe } from '../fragrances/fragrance-types.js';

/**
 * Canonical order for resolving a duplicated garment assignment (WP1).
 * When one garment id is chosen for two slots, the assignment in the
 * earliest slot in this order is kept and the later ones are dropped (if
 * optional) — this matches the framework display order, so the kept role
 * is the one the user sees first. Deterministic regardless of the model's
 * chosenIds key order.
 */
export const SLOT_ASSIGNMENT_PRIORITY: readonly OutfitSlot[] = [
  'footwear',
  'bottoms',
  'primaryTop',
  'secondaryTop',
  'thermalLayer',
  'outerwear',
  'hat',
  'bag',
  'watch',
  'sunglasses',
];

export type DuplicateNormalizationResult =
  | { outcome: 'ok' }
  | { outcome: 'normalized'; droppedSlots: OutfitSlot[] }
  | { outcome: 'reject' };

/**
 * Enforces "one garment ID, one position" on an already suit-normalized
 * bySlot map (WP1, revised per ChatGPT challenge). A garment may be
 * ELIGIBLE for multiple roles (e.g. a sweater for both secondaryTop and
 * thermalLayer on smart-casual) — the defect is assigning the SAME id to
 * two simultaneous positions, not the eligibility itself. So:
 *   - keep the assignment in the earliest slot (SLOT_ASSIGNMENT_PRIORITY)
 *     and drop the duplicate from later slots when those slots are
 *     OPTIONAL — the outfit stays valid without them, and the garment is
 *     still present under its kept role (the item set is unchanged, so
 *     whyItWorks needs no amendment).
 *   - if dropping the duplicate would leave a REQUIRED slot empty, the
 *     outfit is ambiguous: removing it invalidates the outfit, and
 *     substituting another garment would guess at the stylist's intent
 *     and can invalidate colour/layering coordination — reject instead.
 * Mutates `bySlot` (removes dropped slots). The suit dual-role is the one
 * legitimate same-id case and must already have been normalized before
 * this runs.
 */
export function normalizeDuplicateSlotAssignments<TItem extends BuilderClosetItem>(params: {
  bySlot: Map<string, string>;
  itemsById: Map<string, TItem>;
  tier: TierSlug;
}): DuplicateNormalizationResult {
  const { bySlot, itemsById, tier } = params;
  const requiredSlots = new Set(requiredSlotsForTier(tier));

  // Group slots by chosen id (suit ids are legitimate dual-role and were
  // normalized upstream — skip them here).
  const slotsById = new Map<string, string[]>();
  for (const [slot, id] of bySlot) {
    const item = itemsById.get(id);
    if (item && resolveGarmentGroup(item) === 'suit') continue;
    const slots = slotsById.get(id) ?? [];
    slots.push(slot);
    slotsById.set(id, slots);
  }

  const droppedSlots: OutfitSlot[] = [];
  for (const [, slots] of slotsById) {
    if (slots.length <= 1) continue;
    // Keep the earliest slot in canonical order; the rest are duplicates.
    const ordered = [...slots].sort(
      (a, b) => SLOT_ASSIGNMENT_PRIORITY.indexOf(a as OutfitSlot) - SLOT_ASSIGNMENT_PRIORITY.indexOf(b as OutfitSlot),
    );
    const [, ...duplicates] = ordered;
    for (const slot of duplicates) {
      if (requiredSlots.has(slot as OutfitSlot)) {
        // Dropping a required slot leaves an invalid outfit — reject
        // rather than guess (no substitution: it would change the
        // stylist's recommendation).
        return { outcome: 'reject' };
      }
      bySlot.delete(slot);
      droppedSlots.push(slot as OutfitSlot);
    }
  }

  return droppedSlots.length > 0 ? { outcome: 'normalized', droppedSlots } : { outcome: 'ok' };
}

export type ChoiceOutfitDiagnosis = {
  index: number;
  outcome: 'accepted' | 'normalized' | 'rejected';
  /** Machine-readable rejection code; present only when outcome is 'rejected'. */
  rejectionCode?: 'empty' | 'invalid-id' | 'duplicate-unresolvable' | 'duplicate-set';
  /** Optional slots dropped to normalize a duplicate assignment; present only when outcome is 'normalized'. */
  normalizedSlots?: string[];
};

/**
 * Structured per-outfit diagnosis for a model's choice response (WP1).
 * Mirrors resolveChoiceOutfits' decision order (empty → invalid-id →
 * duplicate normalization → duplicate-set) WITHOUT building resolved
 * outfits — the service logs this (structured only: no raw model output,
 * no item ids) when a batch resolves to zero, so the next failure is a
 * one-line diagnosis instead of a mystery. Keep in sync with
 * resolveChoiceOutfits; the test suite asserts agreement between the two
 * on the same inputs.
 */
export function diagnoseChoiceOutfits<TItem extends BuilderClosetItem>(params: {
  outfits: ChoiceOutfit[];
  idsBySlot: Record<string, string[]>;
  validAccessoryIds: ReadonlySet<string>;
  fixedItemIds: string[];
  itemsById: Map<string, TItem>;
  tier: TierSlug;
}): ChoiceOutfitDiagnosis[] {
  const validIdSets = new Map(Object.entries(params.idsBySlot).map(([slot, ids]) => [slot, new Set(ids)]));
  const seenKeys = new Set<string>();
  const diagnoses: ChoiceOutfitDiagnosis[] = [];

  for (const outfit of params.outfits) {
    const chosenEntries = Object.entries(outfit.chosenIds).filter((entry): entry is [string, string] => entry[1] !== null);
    if (chosenEntries.length === 0) {
      diagnoses.push({ index: outfit.index, outcome: 'rejected', rejectionCode: 'empty' });
      continue;
    }

    const valid = chosenEntries.every(([slot, id]) => validIdSets.get(slot)?.has(id));
    if (!valid) {
      diagnoses.push({ index: outfit.index, outcome: 'rejected', rejectionCode: 'invalid-id' });
      continue;
    }

    const bySlot = new Map(chosenEntries);
    const bottomsItem = bySlot.has('bottoms') ? params.itemsById.get(bySlot.get('bottoms')!) : undefined;
    const secondaryTopItem = bySlot.has('secondaryTop') ? params.itemsById.get(bySlot.get('secondaryTop')!) : undefined;
    if (bottomsItem && resolveGarmentGroup(bottomsItem) === 'suit' && bySlot.has('secondaryTop')) {
      bySlot.set('secondaryTop', bottomsItem.id);
    } else if (secondaryTopItem && resolveGarmentGroup(secondaryTopItem) === 'suit' && bySlot.has('bottoms')) {
      bySlot.set('bottoms', secondaryTopItem.id);
    }

    const normalization = normalizeDuplicateSlotAssignments({ bySlot, itemsById: params.itemsById, tier: params.tier });
    if (normalization.outcome === 'reject') {
      diagnoses.push({ index: outfit.index, outcome: 'rejected', rejectionCode: 'duplicate-unresolvable' });
      continue;
    }

    const accessoryIds = [...new Set(outfit.accessoryIds)].filter((id) => params.validAccessoryIds.has(id));
    const chosenIds = [...new Set(bySlot.values())];
    const itemIds = [...params.fixedItemIds, ...chosenIds, ...accessoryIds];
    const key = [...itemIds].sort().join('|');
    if (seenKeys.has(key)) {
      diagnoses.push({ index: outfit.index, outcome: 'rejected', rejectionCode: 'duplicate-set' });
      continue;
    }
    seenKeys.add(key);

    diagnoses.push(
      normalization.outcome === 'normalized'
        ? { index: outfit.index, outcome: 'normalized', normalizedSlots: normalization.droppedSlots }
        : { index: outfit.index, outcome: 'accepted' },
    );
  }

  return diagnoses;
}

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

    // One garment ID, one position (WP1, revised per ChatGPT challenge).
    // A duplicate is normalized, not auto-repaired by substitution and
    // not silently legitimized: keep the earliest assignment, drop the
    // duplicate from later OPTIONAL slots (the garment stays in the outfit
    // under its kept role — the item set is unchanged, so whyItWorks needs
    // no amendment); reject the outfit when dropping would leave a
    // REQUIRED slot empty, because substituting another garment would
    // guess at the stylist's intent.
    const normalization = normalizeDuplicateSlotAssignments({ bySlot, itemsById: params.itemsById, tier: params.tier });
    if (normalization.outcome === 'reject') continue;

    const accessoryIds = [...new Set(outfit.accessoryIds)].filter((id) => params.validAccessoryIds.has(id));
    const chosenIds = [...new Set(bySlot.values())]; // dedupe the suit id appearing under both slots
    const itemIds = [...params.fixedItemIds, ...chosenIds, ...accessoryIds];
    const key = [...itemIds].sort().join('|');
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    // Framework from the authoritative assignment (WP1): this bySlot is the
    // actual slot each item fills — the model chose secondaryTop for the
    // sweater and the duplicate thermalLayer was dropped. Re-deriving via
    // classifyItemsBySlot would re-assign a dual-role garment to its FIRST
    // group slot (knitwear → thermalLayer) and display it under the wrong
    // row. Fixed items (e.g. a kept piece for a variant swap) are not in
    // bySlot — classify them by group into any slot the assignment left
    // empty, so they still show in the framework.
    const framedBySlot: Partial<Record<OutfitSlot, TItem>> = {};
    for (const [slot, id] of bySlot) {
      const item = params.itemsById.get(id);
      if (item) framedBySlot[slot as OutfitSlot] = item;
    }
    for (const id of params.fixedItemIds) {
      const item = params.itemsById.get(id);
      if (!item) continue;
      const group = resolveGarmentGroup(item);
      const slot = group ? GROUP_TO_SLOTS[group]?.[0] : undefined;
      if (slot && !framedBySlot[slot]) framedBySlot[slot] = item;
    }
    const framedAccessoryItems = accessoryIds
      .map((id) => params.itemsById.get(id))
      .filter((item): item is TItem => item !== undefined);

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

/**
 * Appends a factual, deterministic note to AI-written styling commentary
 * after a deterministic change alters the outfit's item set (03.6 #8).
 * The AI wrote whyItWorks before the change; without the note the
 * commentary can praise a removed item or omit an added one. No AI call —
 * the note names exactly what changed. Additions read as a finish
 * ("Finished with the white leather sneakers."); removals as an absence
 * ("Worn without the straw boater."). No change → the text is returned
 * untouched.
 */
export function amendWhyItWorksForItemChange(
  whyItWorks: string,
  changes: { addedTitles?: string[]; removedTitles?: string[] },
): string {
  const notes: string[] = [];
  if (changes.addedTitles?.length) notes.push(`Finished with ${joinItemTitles(changes.addedTitles)}.`);
  if (changes.removedTitles?.length) notes.push(`Worn without ${joinItemTitles(changes.removedTitles)}.`);
  if (!notes.length) return whyItWorks;
  const base = whyItWorks.trim();
  return base ? `${base} ${notes.join(' ')}` : notes.join(' ');
}

function joinItemTitles(titles: string[]): string {
  const named = titles.map((t) => `the ${t}`);
  if (named.length === 1) return named[0]!;
  return `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}`;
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
  outfits: { items: TMapped[]; framework: FrameworkBreakdown; whyItWorks?: string }[],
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
    // The AI wrote whyItWorks before this deterministic addition — amend
    // the commentary with a factual note (03.6 #8) instead of leaving it
    // praising an outfit that silently gained a pair of shoes.
    if (typeof outfit.whyItWorks === 'string') {
      outfit.whyItWorks = amendWhyItWorksForItemChange(outfit.whyItWorks, { addedTitles: [picked.title] });
    }
    const footwearSlot = outfit.framework.slots.find((slot) => slot.label === 'Footwear');
    if (footwearSlot) footwearSlot.items = [{ title: picked.title, closetItemId: picked.id }];
  }
}
