import { describe, expect, it } from 'vitest';

import {
  buildTierRoleShortlists,
  resolveClosetOnlyRecommendation,
  type ClosetOnlyItem,
  type TierRoleIdSets,
} from '../closet-only-resolution';
import type { ClosetOnlyOutfitRecommendation } from '../outfits.schemas';
import { weatherGates, type TierSlug } from '../../closet/closet-taxonomy';

// ── What this file is ───────────────────────────────────────────────────────
//
// R4-W re-pin of two backend characterization files, run against the
// local-first implementation in domain/outfits/closet-only-resolution.ts
// (the backend's outfits.service.ts re-exports these exact functions from
// @vesture/domain — the backend tests were testing this module through the
// re-export, so the port is exact, same inputs, same assertions):
//
//  - backend/src/modules/outfits/__tests__/closet-only-accessories.
//    characterization.test.ts (13 tests): watch/sunglasses required-accessory
//    backfill in resolveClosetOnlyRecommendation, hat/bag shortlist
//    exclusion, weatherGates output shape.
//  - backend/src/modules/outfits/__tests__/closet-only-suit-duplicate.
//    characterization.test.ts (4 tests): first-wins for competing items,
//    suit beats non-suit competitor + dual-role promotion.
//
// Both backend files are deleted once this file is green. Each test below
// is labeled (A) correct behavior that survived the R4-W accessory-backfill
// fix unchanged, or was labeled (B) when that fix intentionally changed it
// — see the backend files' own header comments for the before/after.
//
// F7 (Dec 2026) superseded R4-W's watch/sunglasses backfill specifically:
// TIER_SLOT_RULES (closet-taxonomy.ts) no longer marks either required for
// any tier (the same "accessories forced regardless of context" defect
// reported for Build-from-closet applied here too, since both pipelines
// read the same table), so fillRequiredAccessorySlots is now a no-op for
// them. The tests that used to assert the R4-W backfill are updated below
// to assert the new, corrected behavior instead of being deleted, so the
// history of why it changed stays legible.

// The backend fixtures carry silhouette/season/brand fields the resolver
// never reads (resolveGarmentGroup uses category + title; synthesizePiece
// uses title/category/colorFamily/material/formality/id). They are kept
// here so the ported inputs stay identical to the characterized ones.
type TestItem = ClosetOnlyItem & {
  silhouette?: string | null;
  season?: string | null;
  brand?: string | null;
};

function makeItem(overrides: {
  id: string;
  title: string;
  category: string;
  colorFamily?: string | null;
  formality?: string | null;
  silhouette?: string | null;
  season?: string | null;
  material?: string | null;
  brand?: string | null;
}): TestItem {
  return {
    colorFamily: null,
    formality: null,
    silhouette: null,
    season: null,
    material: null,
    brand: null,
    ...overrides,
  };
}

const WATCH = makeItem({ id: 'watch-1', title: 'Steel Watch', category: 'Watch', formality: 'Casual' });
const SUNGLASSES = makeItem({ id: 'sunglasses-1', title: 'Aviators', category: 'Sunglasses', formality: 'Casual' });
const FOOTWEAR = makeItem({ id: 'shoes-1', title: 'White Sneakers', category: 'Sneakers', formality: 'Casual' });
const BOTTOMS = makeItem({ id: 'bottoms-1', title: 'Chinos', category: 'Trousers', formality: 'Casual' });
const TOP = makeItem({ id: 'top-1', title: 'Tee', category: 'T-Shirt', formality: 'Casual' });
const BELT = makeItem({ id: 'belt-1', title: 'Brown Belt', category: 'Belt', formality: 'Casual' });

const TROUSERS_A = makeItem({ id: 'trousers-a', title: 'Chinos', category: 'Trousers', formality: 'Casual' });
const TROUSERS_B = makeItem({ id: 'trousers-b', title: 'Wool Trousers', category: 'Trousers', formality: 'Casual' });
const SUIT = makeItem({ id: 'suit-1', title: 'Navy Suit', category: 'Suit', formality: 'Formal' });

function baseRecommendation(overrides: Partial<ClosetOnlyOutfitRecommendation>): ClosetOnlyOutfitRecommendation {
  return {
    tier: 'casual',
    title: 'Weekend look',
    anchorItem: 'White sneakers',
    keyPieceIds: [BOTTOMS.id, TOP.id],
    shoeIds: [FOOTWEAR.id],
    accessoryIds: [],
    fitNotes: ['Relaxed fit', 'True to size'],
    whyItWorks: 'Simple and clean.',
    stylingDirection: 'Keep it casual.',
    detailNotes: ['Roll the sleeves', 'Tuck in the front'],
    primaryVibe: 'AROMATIC_SPORTY',
    ...overrides,
  };
}

function idSetsWith(accessories: string[]): TierRoleIdSets {
  return {
    keyPieces: new Set([BOTTOMS.id, TOP.id]),
    shoes: new Set([FOOTWEAR.id]),
    accessories: new Set(accessories),
  };
}

const ALL_ITEMS = [WATCH, SUNGLASSES, FOOTWEAR, BOTTOMS, TOP, BELT];
const itemsById = new Map(ALL_ITEMS.map((item) => [item.id, item]));

describe('resolveClosetOnlyRecommendation — watch/sunglasses accessory resolution (current behavior)', () => {
  it('(A, correct) includes watch when the closet has one AND the model chose its id', () => {
    const recommendation = baseRecommendation({ accessoryIds: [WATCH.id] });
    const idSets = idSetsWith([WATCH.id]);
    const result = resolveClosetOnlyRecommendation(recommendation, idSets, itemsById, ALL_ITEMS);
    expect(result.accessories.map((piece) => piece.display_name)).toContain(WATCH.title);
  });

  it('(F7) does NOT backfill watch when the model returned no accessoryIds, even with an eligible one in the closet', () => {
    const recommendation = baseRecommendation({ accessoryIds: [] });
    const idSets = idSetsWith([WATCH.id]); // eligible watch exists in the shortlist
    const result = resolveClosetOnlyRecommendation(recommendation, idSets, itemsById, ALL_ITEMS);
    // R4-W had briefly made this a guaranteed backfill (closing a different
    // gap: the model silently dropping a watch it DID mean to include).
    // F7 (Dec 2026) supersedes that: watch/sunglasses are no longer
    // TIER_SLOT_RULES-required for any tier at all (the same "forced
    // regardless of context" defect reported for Build-from-closet also
    // applied here, since both read the same table) — an indoor-office
    // outfit shouldn't gain sunglasses just because the closet has a pair.
    expect(result.accessories.map((piece) => piece.display_name)).not.toContain(WATCH.title);
  });

  it('(A, correct) omits watch without failing generation when the closet has none at all', () => {
    const recommendation = baseRecommendation({ accessoryIds: [] });
    const idSets = idSetsWith([]); // no watch anywhere in this closet
    expect(() => resolveClosetOnlyRecommendation(recommendation, idSets, itemsById, ALL_ITEMS)).not.toThrow();
    const result = resolveClosetOnlyRecommendation(recommendation, idSets, itemsById, ALL_ITEMS);
    expect(result.accessories).toHaveLength(0);
  });

  it('(F7) does NOT backfill sunglasses when the model returned no accessoryIds, even with an eligible pair in the closet', () => {
    const recommendation = baseRecommendation({ accessoryIds: [] });
    const idSets = idSetsWith([SUNGLASSES.id]);
    const result = resolveClosetOnlyRecommendation(recommendation, idSets, itemsById, ALL_ITEMS);
    expect(result.accessories.map((piece) => piece.display_name)).not.toContain(SUNGLASSES.title);
  });

  it('(A, correct) omits sunglasses without failing generation when the closet has none at all', () => {
    const recommendation = baseRecommendation({ accessoryIds: [] });
    const idSets = idSetsWith([]);
    const result = resolveClosetOnlyRecommendation(recommendation, idSets, itemsById, ALL_ITEMS);
    expect(result.accessories).toHaveLength(0);
  });

  it('(A, correct) the model\'s own explicit accessory picks are always honoured — picking only watch never drops it, and never pulls in the un-chosen sunglasses', () => {
    const recommendation = baseRecommendation({ accessoryIds: [WATCH.id] }); // model chose watch only
    const idSets = idSetsWith([WATCH.id, SUNGLASSES.id]); // both were eligible
    const result = resolveClosetOnlyRecommendation(recommendation, idSets, itemsById, ALL_ITEMS);
    const names = result.accessories.map((piece) => piece.display_name);
    expect(names).toContain(WATCH.title);
    // F7: sunglasses are never added just because they were eligible — the
    // model has to actually choose them.
    expect(names).not.toContain(SUNGLASSES.title);
  });

  it('(A, correct) neither watch nor sunglasses available — generation still resolves, no throw, no forced pick', () => {
    const recommendation = baseRecommendation({ accessoryIds: [] });
    const idSets = idSetsWith([]);
    const result = resolveClosetOnlyRecommendation(recommendation, idSets, itemsById, ALL_ITEMS);
    expect(result.keyPieces.length).toBeGreaterThan(0);
    expect(result.shoes.length).toBeGreaterThan(0);
    expect(result.accessories).toHaveLength(0);
  });

  it('(A, correct) an omitted belt is NOT backfilled — Additional Accessories stay opt-in', () => {
    const recommendation = baseRecommendation({ accessoryIds: [] }); // model chose nothing at all
    const idSets = idSetsWith([BELT.id]); // an eligible belt exists but was never chosen
    const result = resolveClosetOnlyRecommendation(recommendation, idSets, itemsById, ALL_ITEMS);
    expect(result.accessories.map((piece) => piece.display_name)).not.toContain(BELT.title);
  });

  it('(A, correct) Additional Accessories (belt/scarf/tie/socks) remain purely optional, and an un-chosen eligible watch is not added alongside them', () => {
    const recommendation = baseRecommendation({ accessoryIds: [BELT.id] });
    const idSets = idSetsWith([BELT.id, WATCH.id]); // model only picked the belt; watch was eligible but never chosen
    const result = resolveClosetOnlyRecommendation(recommendation, idSets, itemsById, ALL_ITEMS);
    const names = result.accessories.map((piece) => piece.display_name);
    expect(names).toContain(BELT.title);
    // F7: watch is no longer force-backfilled just because it was eligible.
    expect(names).not.toContain(WATCH.title);
  });

  it('(A, correct) footwear (required: true) DOES get a guaranteed fallback pick — contrast case showing the gap is specific to the accessories bucket', () => {
    const recommendation = baseRecommendation({ shoeIds: ['not-a-real-id'] }); // model's pick doesn't validate
    const idSets = idSetsWith([]);
    const result = resolveClosetOnlyRecommendation(recommendation, idSets, itemsById, ALL_ITEMS);
    expect(result.shoes).toHaveLength(1); // falls back to the shortlist's first eligible item
    expect(result.shoes[0]?.display_name).toBe(FOOTWEAR.title);
  });
});

describe('buildTierRoleShortlists — accessory shortlisting (current behavior)', () => {
  const TIERS: TierSlug[] = ['casual', 'smart-casual', 'business'];

  it.each(TIERS)('(A, correct) shortlists an eligible watch and sunglasses for %s regardless of weather flags', (tier) => {
    const closetItems = [WATCH, SUNGLASSES, FOOTWEAR, BOTTOMS, TOP];
    const hot = buildTierRoleShortlists({
      closetItems, tier, includeThermalLayer: false, includeOuterwear: false, includeHat: false, includeBag: false,
    });
    const cold = buildTierRoleShortlists({
      closetItems, tier, includeThermalLayer: true, includeOuterwear: true, includeHat: false, includeBag: false,
    });
    expect(hot.idSets.accessories.has(WATCH.id)).toBe(true);
    expect(hot.idSets.accessories.has(SUNGLASSES.id)).toBe(true);
    // (B, incorrect by omission) weather has NO effect on sunglasses shortlisting today —
    // both "hot" and "cold" flag combinations shortlist sunglasses identically. Whether
    // sunglasses should be weather-gated at all is a product decision Part 3 does not
    // make on its own; this test only pins down that no such gating exists right now.
    expect(cold.idSets.accessories.has(SUNGLASSES.id)).toBe(hot.idSets.accessories.has(SUNGLASSES.id));
    expect(cold.idSets.accessories.has(WATCH.id)).toBe(hot.idSets.accessories.has(WATCH.id));
  });

  it.each(TIERS)('(A, correct) still shortlists sunglasses for %s even when its only item is formality-mismatched (degrades gracefully, never empty)', (tier) => {
    const mismatchedSunglasses = makeItem({ id: 'sunglasses-mismatch', title: 'Sport Sunglasses', category: 'Sunglasses', formality: 'Casual' });
    const closetItems = [mismatchedSunglasses, FOOTWEAR, BOTTOMS, TOP];
    const { idSets } = buildTierRoleShortlists({
      closetItems, tier, includeThermalLayer: false, includeOuterwear: false, includeHat: false, includeBag: false,
    });
    // business targets Formal (rank 3) vs a Casual (rank 0) sunglasses item — worst-case
    // mismatch — filterByFormalityBand still widens to the full candidate set rather than
    // excluding the slot entirely ("a slightly-off option beats none").
    expect(idSets.accessories.has(mismatchedSunglasses.id)).toBe(true);
  });

  it('(A, correct) hat/bag are excluded from the shortlist unless explicitly opted in', () => {
    const hat = makeItem({ id: 'hat-1', title: 'Baseball Cap', category: 'Hat', formality: 'Casual' });
    const bag = makeItem({ id: 'bag-1', title: 'Tote Bag', category: 'Bag', formality: 'Casual' });
    const closetItems = [hat, bag, FOOTWEAR, BOTTOMS, TOP];

    const optedOut = buildTierRoleShortlists({
      closetItems, tier: 'casual', includeThermalLayer: false, includeOuterwear: false, includeHat: false, includeBag: false,
    });
    expect(optedOut.idSets.accessories.has(hat.id)).toBe(false);
    expect(optedOut.idSets.accessories.has(bag.id)).toBe(false);

    const optedIn = buildTierRoleShortlists({
      closetItems, tier: 'casual', includeThermalLayer: false, includeOuterwear: false, includeHat: true, includeBag: true,
    });
    expect(optedIn.idSets.accessories.has(hat.id)).toBe(true);
    expect(optedIn.idSets.accessories.has(bag.id)).toBe(true);
  });
});

describe('weatherGates — what weather actually governs today', () => {
  it('(A, correct) only ever returns thermalLayer/outerwear flags — sunglasses/watch are not part of its output at all', () => {
    const result = weatherGates(5, 'casual');
    expect(Object.keys(result).sort()).toEqual(['includeOuterwear', 'includeThermalLayer']);
  });

  it('(A, correct) null temperature (unknown weather) defaults to including both thermal layer and outerwear', () => {
    expect(weatherGates(null, 'casual')).toEqual({ includeThermalLayer: true, includeOuterwear: true });
  });
});

// ── Suit-duplicate handling (re-pin of closet-only-suit-duplicate) ──────────
//
// This engine's schema is structurally different from the other two: model
// output is a flat keyPieceIds ARRAY (no per-slot key), so "two items compete
// for one slot" is the only way a collision can even arise here — there is no
// slot-keyed chosenIds map to duplicate an id across the way closet-outfits'
// resolveChoiceOutfits or trips' chooseFullClosetDay / generateDayVariants
// work. normalizeKeyPieceRoles resolves a collision by FIRST-WINS, with one
// exception: a suit item beats an already-placed non-suit item for the same
// slot. There is NO outfit-level rejection here — unlike
// resolveChoiceOutfits, which rejects the WHOLE outfit if a non-suit id ends
// up duplicated across two slots. This is a real, verified difference.

const SUIT_ALL_ITEMS = [TROUSERS_A, TROUSERS_B, SUIT, TOP, FOOTWEAR];
const suitItemsById = new Map(SUIT_ALL_ITEMS.map((item) => [item.id, item]));

function suitBaseRecommendation(overrides: Partial<ClosetOnlyOutfitRecommendation>): ClosetOnlyOutfitRecommendation {
  return {
    tier: 'smart-casual',
    title: 'Look',
    anchorItem: 'Chinos',
    keyPieceIds: [],
    shoeIds: [FOOTWEAR.id],
    accessoryIds: [],
    fitNotes: [],
    whyItWorks: '',
    stylingDirection: '',
    detailNotes: [],
    primaryVibe: 'FRESH_CLEAN',
    ...overrides,
  };
}

function suitIdSetsWith(keyPieces: string[]): TierRoleIdSets {
  return {
    keyPieces: new Set(keyPieces),
    shoes: new Set([FOOTWEAR.id]),
    accessories: new Set(),
  };
}

describe('resolveClosetOnlyRecommendation — two different (non-suit) items competing for the same slot', () => {
  it('the FIRST item the model listed for a slot wins; a later competing pick for the same slot is silently dropped entirely — no error, no fallback, no partial substitution', () => {
    // Both TROUSERS_A and TROUSERS_B resolve to the same 'bottoms' slot.
    const recommendation = suitBaseRecommendation({ keyPieceIds: [TROUSERS_A.id, TROUSERS_B.id, TOP.id] });
    const idSets = suitIdSetsWith([TROUSERS_A.id, TROUSERS_B.id, TOP.id]);
    const result = resolveClosetOnlyRecommendation(recommendation, idSets, suitItemsById, SUIT_ALL_ITEMS);
    const ids = result.closetItemIds;
    expect(ids).toContain(TROUSERS_A.id);
    expect(ids).not.toContain(TROUSERS_B.id); // silently dropped — never appears anywhere in the resolved outfit
  });

  it('listing them in the opposite order flips which one wins — confirms the rule is "first in keyPieceIds", not any deeper preference', () => {
    const recommendation = suitBaseRecommendation({ keyPieceIds: [TROUSERS_B.id, TROUSERS_A.id, TOP.id] });
    const idSets = suitIdSetsWith([TROUSERS_A.id, TROUSERS_B.id, TOP.id]);
    const result = resolveClosetOnlyRecommendation(recommendation, idSets, suitItemsById, SUIT_ALL_ITEMS);
    expect(result.closetItemIds).toContain(TROUSERS_B.id);
    expect(result.closetItemIds).not.toContain(TROUSERS_A.id);
  });
});

describe('resolveClosetOnlyRecommendation — a suit beats an already-placed non-suit competitor for the same slot', () => {
  it('a suit listed AFTER a plain pair of trousers overrides it for bottoms, and is also promoted into secondaryTop (suit dual-role) — the plain trousers are dropped entirely, even though nothing else was ever offered for secondaryTop', () => {
    const recommendation = suitBaseRecommendation({ keyPieceIds: [TROUSERS_A.id, SUIT.id, TOP.id] });
    const idSets = suitIdSetsWith([TROUSERS_A.id, SUIT.id, TOP.id]);
    const result = resolveClosetOnlyRecommendation(recommendation, idSets, suitItemsById, SUIT_ALL_ITEMS);
    const ids = result.closetItemIds ?? [];
    expect(ids).toContain(SUIT.id);
    expect(ids).not.toContain(TROUSERS_A.id);
    // The suit shows up once (deduped) despite structurally filling two slots.
    expect(ids.filter((id) => id === SUIT.id)).toHaveLength(1);
  });

  it('a suit listed BEFORE a plain pair of trousers still wins for bottoms — suit priority is not just "whoever is first"', () => {
    const recommendation = suitBaseRecommendation({ keyPieceIds: [SUIT.id, TROUSERS_A.id, TOP.id] });
    const idSets = suitIdSetsWith([TROUSERS_A.id, SUIT.id, TOP.id]);
    const result = resolveClosetOnlyRecommendation(recommendation, idSets, suitItemsById, SUIT_ALL_ITEMS);
    expect(result.closetItemIds).toContain(SUIT.id);
    expect(result.closetItemIds).not.toContain(TROUSERS_A.id);
  });
});
