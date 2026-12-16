import type { TripOutfitDay } from '@/services/trip-outfits';
import type { ClosetItem } from '@/types/closet';
import { normalizePiece, type OutfitPiece } from '@/types/look-request';
import { findBestClosetMatch, getMatchConfidencePercent, matchTierFor, scoreClosetMatch, type MatchTier } from './closet-match';
import { THRESHOLD } from './closet-match-weights';
import { resolveDisplayAvailabilityState } from './availability/generation-availability-scope';
import { getLocalDayKey } from './week-days';
import type { DetailedAvailabilityState } from '@/domain/closet/garment-availability';

/**
 * Project Rotation Package 6, Workstream A/B, enforcement point 2 — the
 * matched item's current availability, computed read-only AFTER a match
 * is found (never a matching input). `null` when there is no matched
 * item at all (nothing to report) or the matched item is plainly
 * available/unknown (not worth a caller distinguishing). See
 * generation-availability-scope.ts's resolveDisplayAvailabilityState for
 * the full contract and the Decision 2 preference simplification.
 */
function matchedItemAvailabilityState(item: ClosetItem | null): DetailedAvailabilityState | null {
  if (!item) return null;
  const state = resolveDisplayAvailabilityState(item, getLocalDayKey(new Date()));
  return state === 'available' || state === 'unknown-historical-care' ? null : state;
}

// ── Types ──────────────────────────────────────────────────────────────────────

export type TripItemCategory =
  | 'Swimwear'
  | 'Outerwear'
  | 'Tops'
  | 'Bottoms'
  | 'Dresses'
  | 'Shoes'
  | 'Bags'
  | 'Accessories';

export type TripOutfitItem = {
  name: string;
  category: TripItemCategory;
};

/**
 * A piece in an outfit (tier recommendation or trip day) with its closet match.
 * Used by both the look-results card and the trip-day card so they can share the
 * same piece-list rendering and match-sheet interaction.
 *
 * - `label` is the display heading (e.g. 'Starting Piece', 'Top', 'Outerwear').
 * - `category` is set when the piece originated from a trip day — drives grouped rendering.
 *   Look pieces leave it undefined and use `label` flat.
 */
export type LabeledPiece = {
  label: string;
  value: string;
  matchedClosetItem: ClosetItem | null;
  confidencePercent: number;
  /** Gate-based tier of the fuzzy match ('exact' | 'close' | 'alternative'), or null when the piece is unmatched or a direct wardrobe reference (a direct id is a certainty, not a scored guess — its caption is "In your closet"). */
  matchTier?: MatchTier | null;
  isAnchor?: boolean;
  category?: TripItemCategory;
  /** The piece's own dominant-color name (OutfitPiece.metadata.color), when structured metadata exists. Resolved to a display swatch via lib/outfit-color-swatch.ts. */
  colorName?: string;
  /** Project Rotation Package 6 — the matched item's current availability, when it's anything other than plainly available/unknown. Not yet rendered anywhere (see matchedItemAvailabilityState's own comment) — populated so a future UI pass has a stable, already-computed data source. */
  matchedItemAvailabilityState?: DetailedAvailabilityState | null;
};

// ── Trip categorisation ────────────────────────────────────────────────────────

export const TRIP_PACKING_CATEGORY_ORDER: TripItemCategory[] = [
  'Swimwear',
  'Outerwear',
  'Tops',
  'Bottoms',
  'Dresses',
  'Shoes',
  'Bags',
  'Accessories',
];

export const TRIP_OUTFIT_GROUP_ORDER: readonly TripItemCategory[] = [
  'Swimwear',
  'Outerwear',
  'Dresses',
  'Tops',
  'Bottoms',
  'Shoes',
  'Bags',
  'Accessories',
];

export const TRIP_OUTFIT_GROUP_LABELS: Record<TripItemCategory, string> = {
  Swimwear: 'Swimwear',
  Outerwear: 'Outerwear',
  Tops: 'Top',
  Bottoms: 'Bottom',
  Dresses: 'Dress / Jumpsuit',
  Shoes: 'Shoes',
  Bags: 'Bag',
  Accessories: 'Accessories',
};

const CATEGORY_KEYWORDS: [TripItemCategory, string[]][] = [
  ['Swimwear', ['swimsuit', 'bikini', 'boardshort', 'swim trunk', 'swim trunks', 'one-piece', 'swimwear', 'wetsuit', 'swim short']],
  ['Outerwear', ['jacket', 'coat', 'blazer', 'cardigan', 'hoodie', 'windbreaker', 'parka', 'vest', 'puffer', 'trench', 'overcoat', 'jumper', 'overshirt']],
  ['Tops', ['shirt', 'tee', 't-shirt', 'blouse', 'top', 'sweater', 'polo', 'tank', 'turtleneck', 'henley', 'pullover', 'knit']],
  ['Bottoms', ['trouser', 'trousers', 'jeans', 'shorts', 'skirt', 'chino', 'chinos', 'legging', 'leggings', 'jogger', 'joggers', 'pant', 'pants', 'culottes', 'midi', 'maxi']],
  ['Dresses', ['dress', 'jumpsuit', 'romper', 'overalls']],
];

export function categorizeTripItem(
  item: string,
  role: 'piece' | 'shoes' | 'bag' | 'accessory' = 'piece',
): TripItemCategory {
  if (role === 'shoes') return 'Shoes';
  if (role === 'bag') return 'Bags';
  if (role === 'accessory') return 'Accessories';

  const lower = item.toLowerCase();
  for (const [category, keywords] of CATEGORY_KEYWORDS) {
    if (keywords.some((keyword) => lower.includes(keyword))) return category;
  }
  return 'Tops';
}

export function collectTripOutfitItems(day: TripOutfitDay): TripOutfitItem[] {
  const items: TripOutfitItem[] = [];

  for (const piece of day.pieces ?? []) {
    if (piece) items.push({ name: piece, category: categorizeTripItem(piece) });
  }
  if (day.shoes) items.push({ name: day.shoes, category: 'Shoes' });
  if (day.bag) items.push({ name: day.bag, category: 'Bags' });
  for (const accessory of day.accessories ?? []) {
    if (accessory) items.push({ name: accessory, category: 'Accessories' });
  }

  return items;
}

// ── Closet matching ────────────────────────────────────────────────────────────

/**
 * Builds a map of item name → match result for a list of plain-string pieces.
 * Both the trip-day card and the packing list use this to drive their match indicators.
 */
export function buildPieceMatchMap(
  itemNames: string[],
  closetItems: ClosetItem[] | undefined,
  /** Live match sensitivity (0–100); undefined = the unified default (85 raw). */
  sensitivity?: number,
): Map<string, { item: ClosetItem | null; confidencePercent: number }> {
  const map = new Map<string, { item: ClosetItem | null; confidencePercent: number }>();
  if (!closetItems?.length) return map;

  for (const name of itemNames) {
    if (!name || map.has(name)) continue;
    const item = findBestClosetMatch(name, closetItems, undefined, sensitivity);
    map.set(name, {
      item,
      confidencePercent: item ? getMatchConfidencePercent(name, item) : 0,
    });
  }
  return map;
}

export function buildMatchedItemNameSet(
  itemNames: string[],
  closetItems: ClosetItem[] | undefined,
  sensitivity?: number,
): Set<string> {
  const matched = new Set<string>();
  for (const [name, { item }] of buildPieceMatchMap(itemNames, closetItems, sensitivity)) {
    if (item) matched.add(name);
  }
  return matched;
}

// ── Trip day → LabeledPiece adapter ────────────────────────────────────────────

/**
 * Converts a trip day's pieces into the same `LabeledPiece[]` shape look-result cards use,
 * so both flows can render through the shared `PiecesGrid` (components/outfit-anatomy/).
 */
export function buildTripDayLabeledPieces(
  day: TripOutfitDay,
  closetItems: ClosetItem[] | undefined,
  sensitivity?: number,
): LabeledPiece[] {
  const items = collectTripOutfitItems(day);

  if (day.closetItemIds?.length && closetItems?.length) {
    return resolveClosetConstrainedPieces(
      items.map(({ name, category }) => ({ label: TRIP_OUTFIT_GROUP_LABELS[category], value: name, category })),
      day.closetItemIds,
      closetItems,
      sensitivity,
    );
  }

  return items.map(({ name, category }) => {
    const item = closetItems?.length ? findBestClosetMatch(name, closetItems, undefined, sensitivity) : null;
    return {
      label: TRIP_OUTFIT_GROUP_LABELS[category],
      value: name,
      matchedClosetItem: item,
      confidencePercent: item ? getMatchConfidencePercent(name, item) : 0,
      matchTier: item ? matchTierFor(normalizePiece(name), item) : null,
      category,
      matchedItemAvailabilityState: matchedItemAvailabilityState(item),
    };
  });
}

// ── Closet-constrained piece resolution ────────────────────────────────────────

/**
 * Pairs a piece to the best item in a small pre-validated pool (the items a
 * generation already chose for this outfit/day), gated on the legacy raw
 * floor (50) — NOT the unified threshold. The pool is the constraint, so
 * the category gate is the real protection against a wrong pairing: a
 * cross-category slot scores 0 and never pairs. Trip pieces are plain
 * strings, so an exact title match only reaches 78 (inferred category 55
 * + colour 12 + title 11); the unified 85 would unpair real items and
 * strip the direct-reference captions. The whole-closet fallback (the
 * unvalidated search) keeps the unified threshold via findBestClosetMatch.
 */
function findBestPoolMatch(
  pieceOrString: OutfitPiece | string,
  pool: ClosetItem[],
  excludeIds?: ReadonlySet<string>,
): ClosetItem | null {
  const piece = typeof pieceOrString === 'string' ? normalizePiece(pieceOrString) : pieceOrString;
  const candidates = excludeIds?.size ? pool.filter((i) => !excludeIds.has(i.id)) : pool;
  if (!candidates.length || !piece.display_name.trim()) return null;

  let bestItem: ClosetItem | null = null;
  let bestScore = -Infinity;
  for (const item of candidates) {
    const result = scoreClosetMatch(piece, item);
    if (result.total >= THRESHOLD && result.total > bestScore) {
      bestScore = result.total;
      bestItem = item;
    }
  }
  return bestItem;
}

/**
 * Pairs text piece slots to real closet items when the generation was already
 * constrained to a known set of real owned item ids (trip fullCloset days,
 * closet-only look generation) — used instead of `findBestClosetMatch`'s
 * whole-closet fuzzy search, which has no way to know a piece's real id and
 * can confidently match the wrong item out of the user's entire wardrobe.
 * Matching only within the small resolved set, and excluding items already
 * claimed by an earlier slot, means each slot gets its own distinct real item.
 */
export function resolveClosetConstrainedPieces<T extends { label: string; value: string; category?: TripItemCategory; isAnchor?: boolean; closetItemId?: string | null }>(
  slots: T[],
  closetItemIds: string[],
  allClosetItems: ClosetItem[],
  sensitivity?: number,
): (T & { matchedClosetItem: ClosetItem | null; confidencePercent: number; matchTier: MatchTier | null; matchedItemAvailabilityState: DetailedAvailabilityState | null })[] {
  const idSet = new Set(closetItemIds);
  const resolvedPool = allClosetItems.filter((item) => idSet.has(item.id));

  const claimed = new Set<string>();
  return slots.map((slot) => {
    // Direct wardrobe reference (03.6 #2): when the piece already carries
    // its real item id — closet-only generation, Build from closet — resolve
    // it by id, never re-match by title. A title re-match can confidently
    // pair the wrong item when two wardrobe items share similar titles.
    // A stale id (item deleted since generation) falls through to the
    // fuzzy paths below rather than vanishing.
    let item: ClosetItem | null = null;
    let directReference = false;
    if (slot.closetItemId) {
      item = allClosetItems.find((candidate) => candidate.id === slot.closetItemId) ?? null;
      if (item) {
        claimed.add(item.id);
        // A direct id is a certainty, not a scored guess — report full
        // confidence so no downstream threshold can demote the real item
        // for a title that merely differs from the AI's wording.
        directReference = true;
      }
    }
    if (!item) {
      item = resolvedPool.length ? findBestPoolMatch(slot.value, resolvedPool, claimed) : null;
    }
    // The generation prompt sometimes narrates a piece it never actually
    // included a real id for (despite being told not to) — rather than let
    // that piece silently vanish from the card while the rationale still
    // describes it, fall back to a whole-closet search so it gets *some*
    // real match instead of none. findBestClosetMatch already gates on a
    // minimum confidence internally, so a poor fallback still returns null.
    // The fallback uses the unified threshold (via sensitivity), and its
    // tier is capped at Alternative: this is a best-effort whole-closet
    // guess for a piece the generation never gave a real id, so it must
    // never claim exactness or closeness.
    let fromFallback = false;
    if (!item) {
      item = findBestClosetMatch(slot.value, allClosetItems, claimed, sensitivity);
      fromFallback = Boolean(item);
    }
    if (item) claimed.add(item.id);
    const tier = item && !directReference ? matchTierFor(normalizePiece(slot.value), item) : null;
    return {
      ...slot,
      matchedClosetItem: item,
      confidencePercent: item ? (directReference ? 100 : getMatchConfidencePercent(slot.value, item)) : 0,
      // A direct id is a certainty, not a scored guess — no tier. A fuzzy
      // pool match gets its gate-based tier from the local scorer. A
      // whole-closet fallback match is capped at Alternative.
      matchTier: fromFallback && (tier === 'exact' || tier === 'close') ? 'alternative' : tier,
      matchedItemAvailabilityState: matchedItemAvailabilityState(item),
    };
  });
}
