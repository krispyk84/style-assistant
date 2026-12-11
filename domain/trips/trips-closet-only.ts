// Local-first migration: extracted from backend/src/modules/trips/trips.service.ts
// (previously inline, ~430 lines) into a shared, generic domain/ module —
// same treatment domain/outfits/closet-only-resolution.ts got for Create a
// Look's closetOnly path. Generic over the caller's own closet-item row
// shape (TItem) so both the backend (Prisma rows) and the on-device app
// (SQLite rows) share one implementation.
//
// chooseFullClosetDay mixes pure shortlist/resolution logic with ONE real AI
// call (the day-choice structured response) — rather than force the AI call
// itself to be platform-agnostic, the function takes an injected
// `askForDayChoice` callback that performs that one call (with whichever
// auth/client shape this platform's openAiClient needs) and returns the
// validated result or null on failure; every other step (shortlist
// building, cap narrowing, anchor pinning, response validation, bySlot
// resolution, rationale guarding, required-slot backfill) stays identical
// between platforms and lives here once.

import {
  buildAccessoryShortlist,
  buildFrameworkBreakdown,
  buildOutfitSlotShortlists,
  fillMissingRequiredSlots,
  normalizeSuitDualRole,
  type BuilderClosetItem,
} from '../closet/closet-outfit-builder.js';
import {
  FORMALITY_RANK,
  resolveGarmentGroup,
  GROUP_TO_SLOTS,
  requiredSlotsForTier,
  requiredWeatherLayer,
  TIER_FORMALITY_TARGET,
  weatherGates,
  type OutfitSlot,
  type TierSlug,
} from '../closet/closet-taxonomy.js';
import { validateTorsoLayerCount } from '../ai-prompts/visualization-contract.js';
import { reconcileOutfitCompatibility, type CompatibilityPiece } from '../closet/outfit-compatibility.js';
import { buildTripDayChoiceUserPrompt, type TripDayToChoose } from '../ai-prompts/trips.prompts.js';
import type { ClosetOutfitIndexItem, ClosetOutfitSlotShortlists } from '../ai-prompts/closet-outfits.prompts.js';
import { buildTripDayChoiceJsonSchema } from './trips.schemas.js';
import type { FragranceVibe } from '../fragrances/fragrance-types.js';
import type { OutfitFrameworkDto } from '../contracts/outfits.contracts.js';

export type TripBuilderItem = BuilderClosetItem & {
  colorFamily?: string | null;
  silhouette?: string | null;
  season?: string | null;
  material?: string | null;
  brand?: string | null;
};

export function toIndexItem(item: TripBuilderItem): ClosetOutfitIndexItem {
  return {
    id: item.id,
    name: item.title,
    category: item.category,
    color_family: item.colorFamily ?? null,
    formality: item.formality ?? null,
    silhouette: item.silhouette ?? null,
    season: item.season ?? null,
    material: item.material ?? null,
    brand: item.brand || null,
  };
}

// A suit occupies both bySlot.bottoms and bySlot.outerwear as the SAME item
// (normalizeSuitDualRole) — dedupe by id so it's listed once, not twice.
export function dedupeById<TItem extends { id: string }>(items: (TItem | undefined)[]): TItem[] {
  const seen = new Set<string>();
  const result: TItem[] = [];
  for (const item of items) {
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

// ── Freeform (non-closet) path: text-based outerwear/footwear caps ─────────
// Mirrors lib/outfit-piece-display.ts's CATEGORY_KEYWORDS['Outerwear'] on the
// frontend — kept as a separate constant here since that file isn't shared.
// Used to enforce the outerwear cap programmatically for the NON-closet
// (freeform text) path: pure prompt instructions weren't reliable enough
// across ~8 separate, stateless per-day generation calls (each day is its
// own request with no real memory of prior turns beyond a text summary) —
// the model kept inventing a new jacket per day despite being told not to.
const OUTERWEAR_KEYWORDS = ['jacket', 'coat', 'blazer', 'cardigan', 'hoodie', 'windbreaker', 'parka', 'vest', 'puffer', 'trench', 'overcoat', 'jumper', 'overshirt'];

function isOuterwearPiece(piece: string): boolean {
  const lower = piece.toLowerCase();
  return OUTERWEAR_KEYWORDS.some((keyword) => lower.includes(keyword));
}

/**
 * Walks a day's pieces and rewrites any outerwear piece that would exceed
 * the trip's outerwear cap, forcing reuse of an already-used piece (or
 * dropping it entirely when the cap is 0) instead of trusting the model to
 * have self-limited. `usedOuterwear` is threaded through call to call so a
 * multi-day batch (or a progressive per-day loop, via the caller re-passing
 * the accumulated list each request) converges on the same cap regardless
 * of how many separate days/requests are involved.
 */
export function enforceOuterwearCap(
  pieces: string[],
  usedOuterwear: string[],
  cap: number,
): { pieces: string[]; usedOuterwear: string[] } {
  const updatedUsed = [...usedOuterwear];
  const newPieces = pieces.reduce<string[]>((acc, piece) => {
    if (!isOuterwearPiece(piece)) {
      acc.push(piece);
      return acc;
    }
    if (cap <= 0) return acc; // drop outerwear entirely — user asked to pack none

    const existingMatch = updatedUsed.find((used) => used.toLowerCase() === piece.toLowerCase());
    if (existingMatch) {
      acc.push(existingMatch); // normalize wording to the canonical already-used string
      return acc;
    }
    if (updatedUsed.length < cap) {
      updatedUsed.push(piece);
      acc.push(piece);
      return acc;
    }
    // Cap already reached with a genuinely new piece — force reuse instead
    // of letting a new distinct jacket slip through.
    acc.push(updatedUsed[0]!);
    return acc;
  }, []);

  return { pieces: newPieces, usedOuterwear: updatedUsed };
}

/**
 * Same reasoning as enforceOuterwearCap — the "max shoes willing to pack"
 * instruction wasn't reliably holding across ~8 separate, stateless per-day
 * generation calls, so the model would invent a new pair most days. Unlike
 * outerwear, shoes are never dropped even when the cap is reached (or 0) —
 * every day genuinely needs a pair — so this always forces reuse of an
 * already-used pair rather than ever omitting footwear.
 */
export function enforceFootwearCap(
  shoes: string,
  usedFootwear: string[],
  cap: number,
): { shoes: string; usedFootwear: string[] } {
  const updatedUsed = [...usedFootwear];
  const existingMatch = updatedUsed.find((used) => used.toLowerCase() === shoes.toLowerCase());
  if (existingMatch) {
    return { shoes: existingMatch, usedFootwear: updatedUsed };
  }
  if (updatedUsed.length < Math.max(1, cap)) {
    updatedUsed.push(shoes);
    return { shoes, usedFootwear: updatedUsed };
  }
  return { shoes: updatedUsed[0]!, usedFootwear: updatedUsed };
}

export function parseShoesCap(shoesCount: string | undefined): number {
  if (shoesCount === '4+') return 4;
  const n = Number(shoesCount ?? '2');
  return Number.isFinite(n) && n > 0 ? n : 2;
}

/**
 * Enforces the layer ceiling on a resolved day's slots: at most three
 * torso pieces in total (primary top + two). The prompt ceiling alone
 * cannot stop a builder that force-fills required slots, nor a model
 * that chooses both offered weather layers on top of a required blazer
 * — so this runs after the day's bySlot is final. When all four torso
 * slots are filled, the thermal layer is dropped: the blazer and the
 * overcoat are structural, the thermal is the supplement. Pure guard —
 * a no-op when the composition is already within the ceiling.
 */
export function enforceTorsoLayerCeiling<TItem>(bySlot: Partial<Record<OutfitSlot, TItem>>): void {
  if (validateTorsoLayerCount(bySlot) !== null) {
    delete bySlot.thermalLayer;
  }
}

const TORSO_SLOTS: readonly OutfitSlot[] = ['primaryTop', 'secondaryTop', 'thermalLayer', 'outerwear'];

/**
 * Deterministic torso-layer compatibility (outfit-compatibility.ts) — the
 * code-level backstop for the prose TOP LAYERING COORDINATION rule the
 * model sometimes ignores anyway (a real reported bug: a short-sleeve knit
 * polo rendered over a long-sleeve turtleneck). Mirrors
 * closet-outfit-resolution.ts's reconcileTorsoCompatibility, adapted to
 * this module's already-object-shaped `bySlot` (no Map involved) and its
 * single-day (not batch) resolution — a day with no safe removal is left
 * as-is rather than withholding the day entirely, since every trip day
 * must produce SOME outfit; logged for visibility, never thrown. Call
 * BEFORE enforceTorsoLayerCeiling so a qualitative conflict is resolved
 * first, with the layer-count ceiling as the final quantity backstop.
 */
export function enforceTorsoLayerCompatibility<TItem extends { id: string; title: string; category: string }>(
  bySlot: Partial<Record<OutfitSlot, TItem>>,
  requiredSlots: ReadonlySet<OutfitSlot>,
  /** Ids that must never be dropped regardless of slot requiredness — a pinned "definitely bring" anchor, or the kept (non-swapped) pieces of a day-variant swap. */
  fixedItemIds?: ReadonlySet<string>,
): void {
  const pieces: CompatibilityPiece[] = TORSO_SLOTS.filter((slot) => bySlot[slot]).map((slot) => {
    const item = bySlot[slot]!;
    return {
      id: item.id,
      text: item.title,
      category: resolveGarmentGroup(item),
      removable: !requiredSlots.has(slot) && !(fixedItemIds?.has(item.id) ?? false),
    };
  });
  const reconciled = reconcileOutfitCompatibility(pieces);
  if (reconciled.unresolved) {
    console.warn('[trip-day] torso-layer compatibility conflict could not be resolved without removing a required or pinned piece');
    return;
  }
  for (const id of reconciled.droppedIds) {
    for (const slot of TORSO_SLOTS) {
      if (bySlot[slot]?.id === id) {
        delete bySlot[slot];
        break;
      }
    }
  }
}

// Same dayType→formality mapping already stated in trips.prompts.ts's own
// shape-inference instructions — used only to give the fragrance scorer a
// formality signal for non-fullCloset days, which have no explicit
// formalityTier of their own (that field is fullCloset-only).
export function dayTypeToFormalityTier(dayType: string): 'casual' | 'smart-casual' | 'business' {
  if (['business', 'meeting', 'wedding_event'].includes(dayType)) return 'business';
  if (['conference', 'dinner_out', 'sightseeing'].includes(dayType)) return 'smart-casual';
  return 'casual';
}

// ── fullCloset path ──────────────────────────────────────────────────────────

function buildSafeRationale<TItem extends TripBuilderItem>(bySlot: Partial<Record<OutfitSlot, TItem>>): string {
  const names = dedupeById(Object.values(bySlot)).map((item) => item.title);
  return `A complete outfit built entirely from pieces you already own: ${names.join(', ')}.`;
}

// Prompt instructions alone weren't reliably stopping the model from
// narrating a garment it never actually selected — this is a code-level
// backstop: if a category wasn't selected but its name still shows up in
// the rationale, the rationale is untrustworthy and gets replaced with one
// built purely from the real items.
const OUTERWEAR_HALLUCINATION_KEYWORDS = ['jacket', 'coat', 'windbreaker', 'parka', 'trench', 'overcoat', 'anorak', 'bomber'];
const SECONDARY_TOP_HALLUCINATION_KEYWORDS = ['blazer', 'sport jacket', 'sports jacket', 'sport coat'];
const THERMAL_LAYER_HALLUCINATION_KEYWORDS = ['sweater', 'cardigan', 'hoodie', 'sweatshirt', 'jumper', 'pullover', 'fleece', 'overshirt'];

function textMentionsAny(text: string, keywords: string[]): boolean {
  const lower = text.toLowerCase();
  return keywords.some((keyword) => lower.includes(keyword));
}

export function guardAgainstHallucinatedRationale<TItem extends TripBuilderItem>(
  bySlot: Partial<Record<OutfitSlot, TItem>>,
  rationale: string,
): string {
  const mentionsUnselectedOuterwear = !bySlot.outerwear && textMentionsAny(rationale, OUTERWEAR_HALLUCINATION_KEYWORDS);
  const mentionsUnselectedSecondaryTop = !bySlot.secondaryTop && textMentionsAny(rationale, SECONDARY_TOP_HALLUCINATION_KEYWORDS);
  const mentionsUnselectedThermalLayer = !bySlot.thermalLayer && textMentionsAny(rationale, THERMAL_LAYER_HALLUCINATION_KEYWORDS);
  if (mentionsUnselectedOuterwear || mentionsUnselectedSecondaryTop || mentionsUnselectedThermalLayer) {
    return buildSafeRationale(bySlot);
  }
  return rationale;
}

export function mapDaySlotsToDto<TItem extends TripBuilderItem>(
  bySlot: Partial<Record<OutfitSlot, TItem>>,
  extraAccessoryItems: TItem[] = [],
  tier?: TierSlug,
): {
  pieces: string[];
  shoes: string;
  bag: string | null;
  accessories: string[];
  closetItemIds: string[];
  framework?: OutfitFrameworkDto;
} {
  const pieces = dedupeById([bySlot.bottoms, bySlot.primaryTop, bySlot.secondaryTop, bySlot.thermalLayer, bySlot.outerwear]).map((item) => item.title);
  const accessories = dedupeById([bySlot.watch, bySlot.sunglasses, bySlot.hat, ...extraAccessoryItems]).map((item) => item.title);
  const closetItemIds = dedupeById([...Object.values(bySlot), ...extraAccessoryItems]).map((item) => item.id);

  return {
    pieces,
    shoes: bySlot.footwear?.title ?? '',
    bag: bySlot.bag?.title ?? null,
    accessories,
    closetItemIds,
    framework: tier ? buildFrameworkBreakdown({ tier, bySlot, accessoryItems: extraAccessoryItems }) : undefined,
  };
}

const FALLBACK_TRIP_TITLE = 'A Day From Your Closet';
const FALLBACK_TRIP_RATIONALE = 'A complete outfit built entirely from pieces you already own.';

/**
 * Narrows a slot's shortlist once its cross-day cap is reached — replacing
 * free choice with "must reuse an already-used item" (or, for outerwear,
 * omitting the slot entirely if the cap is 0) BEFORE the model ever sees the
 * shortlist, rather than overriding an already-made pick after the fact.
 * See the original backend header comment (preserved in git history) for
 * the full formality-band reasoning behind why a capped slot sometimes
 * stays open rather than forcing reuse.
 */
export function narrowShortlistForCap<TItem extends TripBuilderItem>(
  shortlists: Partial<Record<OutfitSlot, TItem[]>>,
  slot: 'outerwear' | 'footwear',
  usedTitles: string[],
  cap: number,
  allowDrop: boolean,
  closetItems: TItem[],
  targetFormalityRank: number,
): void {
  if (!shortlists[slot]) return;

  if (allowDrop && cap <= 0) {
    delete shortlists[slot];
    return;
  }

  const effectiveCap = allowDrop ? cap : Math.max(1, cap);
  if (usedTitles.length < effectiveCap) return; // room for a new item — leave the shortlist as-is

  const usedItems = closetItems.filter((item) => usedTitles.some((title) => title.toLowerCase() === item.title.toLowerCase()));
  const usedItemsInBand = usedItems.filter((item) => {
    const rank = item.formality ? FORMALITY_RANK[item.formality] ?? 2 : 2;
    return Math.abs(rank - targetFormalityRank) <= 1;
  });

  if (usedItemsInBand.length > 0) {
    shortlists[slot] = usedItemsInBand;
  } else if (usedItems.length === 0 && allowDrop) {
    delete shortlists[slot];
  }
  // else: cap is "full" but nothing already used fits this day's formality —
  // leave the shortlist as originally built so a genuinely new, formality-
  // appropriate pair can still be introduced.
}

// A day/anchor formality mismatch beyond this many ranks is treated as
// implausible (e.g. a business suit forced onto a beach day) and skipped.
const ANCHOR_FORMALITY_DISTANCE_TOLERANCE = 1;

/**
 * Closet-sourced "definitely bring" anchors should actually get featured on
 * the trip, not silently ignored once fullCloset mode is on. See the
 * original backend implementation's header comment (preserved in git
 * history) for the full round-robin/formality-plausibility reasoning.
 */
export function pickAnchorForDay<TItem extends TripBuilderItem>(params: {
  dayIndex: number;
  targetFormalityRank: number;
  closetAnchorItems: TItem[];
  usedAnchorItemIds: ReadonlySet<string>;
}): TItem | null {
  if (params.closetAnchorItems.length === 0) return null;

  const rankOf = (item: TItem): number | undefined => (item.formality ? FORMALITY_RANK[item.formality] : undefined);
  const isPlausible = (item: TItem): boolean => {
    const rank = rankOf(item);
    return rank === undefined || Math.abs(rank - params.targetFormalityRank) <= ANCHOR_FORMALITY_DISTANCE_TOLERANCE;
  };

  const unused = params.closetAnchorItems.filter((item) => !params.usedAnchorItemIds.has(item.id));

  if (unused.length === 0) {
    const rotated = params.closetAnchorItems[params.dayIndex % params.closetAnchorItems.length]!;
    if (isPlausible(rotated)) return rotated;
  }

  const candidates = unused.length > 0 ? unused : params.closetAnchorItems;
  const sorted = [...candidates].sort((a, b) => {
    const rankA = rankOf(a) ?? 2;
    const rankB = rankOf(b) ?? 2;
    return Math.abs(rankA - params.targetFormalityRank) - Math.abs(rankB - params.targetFormalityRank);
  });

  const best = sorted[0]!;
  if (!isPlausible(best)) return null;
  return best;
}

export function updateUsedTitles<TItem extends TripBuilderItem>(
  bySlot: Partial<Record<OutfitSlot, TItem>>,
  slot: 'outerwear' | 'footwear',
  usedTitles: string[],
): string[] {
  const picked = bySlot[slot];
  if (!picked) return usedTitles;
  if (usedTitles.some((title) => title.toLowerCase() === picked.title.toLowerCase())) return usedTitles;
  return [...usedTitles, picked.title];
}

export type TripDayChoiceAiResult = {
  days: Array<{
    index: number;
    title: string;
    rationale: string;
    chosenIds: Record<string, string | null>;
    accessoryIds: string[];
    primaryVibe?: FragranceVibe;
  }>;
};

/**
 * Performs (and is responsible for error-handling around) the single AI
 * call this step needs — platform-specific (different auth/client shape),
 * so injected rather than called directly. Returning null means "fall back
 * to a safe default pick" and is NOT itself an error the caller needs to
 * handle further; chooseFullClosetDay already treats null as expected.
 */
export type AskForTripDayChoice = (params: {
  jsonSchema: ReturnType<typeof buildTripDayChoiceJsonSchema>;
  instructions: string;
  userPrompt: string;
}) => Promise<TripDayChoiceAiResult | null>;

/**
 * Chooses + narrates ONE day via a single LLM call over its formality-
 * filtered shortlists — mirrors domain/outfits/closet-only-resolution.ts's
 * per-tier resolution, scoped to a single day so outerwear/footwear cap-
 * narrowing can be threaded day-by-day even across separate progressive
 * generation requests (the real usage pattern on both platforms).
 */
export async function chooseFullClosetDay<TItem extends TripBuilderItem>(params: {
  index: number;
  closetItems: TItem[];
  dayType: string;
  /** Resolved formality for this day — user's per-day override when present, else the model's shape-decided value. Authoritative; not re-derived from dayType here. */
  formalityTier: TierSlug;
  destination: string;
  climateLabel?: string;
  avgHighC?: number;
  avgLowC?: number;
  excludeItemIds?: ReadonlySet<string>;
  usedOuterwearTitles: string[];
  usedFootwearTitles: string[];
  jacketsCap: number;
  shoesCap: number;
  /** A closet-sourced "definitely bring" anchor forced into this day — see pickAnchorForDay. */
  pinnedItem?: TItem | null;
  /** Freeform "Anything else to note?" text (e.g. "no hoodies") — passed to the choice-step LLM since shortlists have no keyword-exclusion mechanism of their own. */
  specialNeeds?: string | null;
  askForDayChoice: AskForTripDayChoice;
  buildInstructions: () => string;
}): Promise<{
  bySlot: Partial<Record<OutfitSlot, TItem>>;
  accessoryItems: TItem[];
  title: string;
  rationale: string;
  usedOuterwearTitles: string[];
  usedFootwearTitles: string[];
  primaryVibe?: FragranceVibe;
}> {
  const tier = params.formalityTier;
  const targetFormalityRank = TIER_FORMALITY_TARGET[tier] ?? FORMALITY_RANK['Smart Casual'];
  const { includeThermalLayer, includeOuterwear } = weatherGates(params.avgHighC ?? params.avgLowC ?? null, tier);

  const shortlists = buildOutfitSlotShortlists({
    closetItems: params.closetItems,
    targetFormalityRank,
    tier,
    includeThermalLayer,
    includeOuterwear,
    excludeItemIds: params.excludeItemIds,
  });
  const accessoryShortlist = buildAccessoryShortlist(params.closetItems, targetFormalityRank, params.excludeItemIds);

  narrowShortlistForCap(shortlists, 'outerwear', params.usedOuterwearTitles, params.jacketsCap, true, params.closetItems, targetFormalityRank);
  narrowShortlistForCap(shortlists, 'footwear', params.usedFootwearTitles, params.shoesCap, false, params.closetItems, targetFormalityRank);

  // Force the pinned "definitely bring" anchor into whichever slot(s) its
  // category fills (both bottoms+secondaryTop for a Suit) — applied AFTER
  // cap narrowing so a pinned anchor always wins over a cap-driven reuse.
  if (params.pinnedItem) {
    const pinnedGroup = resolveGarmentGroup(params.pinnedItem);
    for (const slot of pinnedGroup ? GROUP_TO_SLOTS[pinnedGroup] ?? [] : []) {
      // hat/bag stay strictly opt-in via the toggle — never force-worn by a pin.
      if (slot === 'hat' || slot === 'bag') continue;
      shortlists[slot] = [params.pinnedItem];
    }
  }

  const slots = (Object.keys(shortlists) as OutfitSlot[]).filter((slot) => (shortlists[slot]?.length ?? 0) > 0);
  const tierRequiredSlots = requiredSlotsForTier(tier);
  const requiredSlots: OutfitSlot[] = [...tierRequiredSlots];
  // At most ONE weather layer is ever required (Item 1c): weatherGates
  // offers both thermal and outerwear in the shortlist as options, but
  // requiring both code-forces four torso layers on a cold business day
  // (primary + blazer + thermal + outerwear). requiredWeatherLayer picks
  // the single required layer (or none) by temperature and tier.
  const weatherLayer = requiredWeatherLayer(params.avgHighC ?? params.avgLowC ?? null, tier);
  if (weatherLayer) requiredSlots.push(weatherLayer);

  if (slots.length === 0) {
    // Even with every shortlist empty (unexpected, but not impossible after
    // cap-narrowing deletes a slot entirely), still try to fill the always-
    // required categories directly from the raw closet — never return a
    // fully-empty day when the closet has anything at all to offer.
    const bySlot: Partial<Record<OutfitSlot, TItem>> = {};
    fillMissingRequiredSlots({ bySlot, closetItems: params.closetItems, requiredSlots, tier, targetFormalityRank });
    normalizeSuitDualRole(bySlot);
    enforceTorsoLayerCompatibility(bySlot, new Set(requiredSlots), params.pinnedItem ? new Set([params.pinnedItem.id]) : undefined);
    enforceTorsoLayerCeiling(bySlot);
    return {
      bySlot,
      accessoryItems: [],
      title: FALLBACK_TRIP_TITLE,
      rationale: FALLBACK_TRIP_RATIONALE,
      usedOuterwearTitles: updateUsedTitles(bySlot, 'outerwear', params.usedOuterwearTitles),
      usedFootwearTitles: updateUsedTitles(bySlot, 'footwear', params.usedFootwearTitles),
    };
  }

  const shortlistsForPrompt: ClosetOutfitSlotShortlists = {};
  const idsBySlot: Record<string, string[]> = {};
  for (const slot of slots) {
    const items = shortlists[slot]!;
    shortlistsForPrompt[slot] = items.map(toIndexItem);
    idsBySlot[slot] = items.map((item) => item.id);
  }
  const requiredSlotsOffered = requiredSlots.filter((slot) => slots.includes(slot));
  const optionalSlots = new Set(slots.filter((slot) => !requiredSlotsOffered.includes(slot)));

  const dayToChoose: TripDayToChoose = {
    index: params.index,
    dayType: params.dayType,
    shortlists: shortlistsForPrompt,
    optionalSlots,
    accessoryShortlist: accessoryShortlist.map(toIndexItem),
  };
  const userPrompt = buildTripDayChoiceUserPrompt({
    days: [dayToChoose],
    destination: params.destination,
    climateLabel: params.climateLabel,
    avgHighC: params.avgHighC,
    specialNeeds: params.specialNeeds,
  });

  const aiResult = await params.askForDayChoice({
    jsonSchema: buildTripDayChoiceJsonSchema({
      slots,
      requiredSlots: requiredSlotsOffered,
      idsBySlot,
      accessoryIds: accessoryShortlist.map((item) => item.id),
      count: 1,
    }),
    instructions: params.buildInstructions(),
    userPrompt,
  });

  let chosen: { title: string; rationale: string; chosenIds: Record<string, string | null>; accessoryIds: string[]; primaryVibe?: FragranceVibe } | null = null;
  if (aiResult) {
    const dayResult = aiResult.days.find((day) => day.index === params.index) ?? aiResult.days[0];
    if (dayResult) {
      const validIdSets = new Map(Object.entries(idsBySlot).map(([slot, ids]) => [slot, new Set(ids)]));
      const chosenEntries = Object.entries(dayResult.chosenIds).filter((entry): entry is [string, string] => entry[1] !== null);
      const valid = chosenEntries.length > 0 && chosenEntries.every(([slot, id]) => validIdSets.get(slot)?.has(id));
      if (valid) {
        chosen = { title: dayResult.title, rationale: dayResult.rationale, chosenIds: dayResult.chosenIds, accessoryIds: dayResult.accessoryIds, primaryVibe: dayResult.primaryVibe };
      }
    }
  }

  const itemsById = new Map(params.closetItems.map((item) => [item.id, item]));
  // C04: a pinned anchor may legitimately sit outside the scoped pool
  // (explicit user pin, honoured as an exception) — it is forced into
  // its slot above, so the resolution map must know it, or bySlot gets
  // an undefined value and fillMissingRequiredSlots crashes reading .id.
  if (params.pinnedItem && !itemsById.has(params.pinnedItem.id)) {
    itemsById.set(params.pinnedItem.id, params.pinnedItem);
  }
  const bySlot: Partial<Record<OutfitSlot, TItem>> = chosen
    ? (Object.fromEntries(
        Object.entries(chosen.chosenIds).filter(([, id]) => id !== null).map(([slot, id]) => [slot, itemsById.get(id!)!]),
      ) as Partial<Record<OutfitSlot, TItem>>)
    : (Object.fromEntries(slots.map((slot) => [slot, shortlists[slot]![0]!])) as Partial<Record<OutfitSlot, TItem>>);
  normalizeSuitDualRole(bySlot);

  const validAccessoryIds = new Set(accessoryShortlist.map((item) => item.id));
  const accessoryItems = [...new Set(chosen?.accessoryIds ?? [])]
    .filter((id) => validAccessoryIds.has(id))
    .map((id) => itemsById.get(id)!);

  // Hard guarantee, no exceptions: footwear/bottoms/primaryTop/watch/
  // sunglasses always, secondaryTop additionally for business, plus the
  // single required weather layer (see requiredWeatherLayer above).
  fillMissingRequiredSlots({ bySlot, closetItems: params.closetItems, requiredSlots, tier, targetFormalityRank });
  normalizeSuitDualRole(bySlot);
  enforceTorsoLayerCompatibility(bySlot, new Set(requiredSlots), params.pinnedItem ? new Set([params.pinnedItem.id]) : undefined);
  enforceTorsoLayerCeiling(bySlot);

  const rationale = guardAgainstHallucinatedRationale(bySlot, chosen?.rationale ?? FALLBACK_TRIP_RATIONALE);

  return {
    bySlot,
    accessoryItems,
    title: chosen?.title ?? FALLBACK_TRIP_TITLE,
    rationale,
    usedOuterwearTitles: updateUsedTitles(bySlot, 'outerwear', params.usedOuterwearTitles),
    usedFootwearTitles: updateUsedTitles(bySlot, 'footwear', params.usedFootwearTitles),
    primaryVibe: chosen?.primaryVibe,
  };
}
