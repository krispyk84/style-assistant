// On-device port of backend/src/modules/trips/trips.service.ts's
// generateTripOutfits/regenerateDay/generateDayVariants/updateDayAccessories,
// as part of the local-first migration's Trips phase.
//
// Structurally parallel to Create a Look: one trip -> N days, each
// independently generated/regenerated via its own AI call. Unlike Create a
// Look, there is no on-device persistence step here at all — progressive
// generation state lives entirely in lib/trip-outfits-storage.ts
// (AsyncStorage, already local, already pure), exactly as it does against
// the real backend today. This file only ever talks to OpenAI (direct) and
// the closet repository (for fullCloset mode); it writes nothing to SQLite.
//
// Two backend integrations are deliberately NOT wired here, matching every
// other domain ported so far: style guide retrieval (always undefined) and
// fragrance recommendations (always [] — no on-device fragrance repository
// exists yet).

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { localImageToDataUrl } from '@/lib/closet-ai/closet-ai-service';
import { imageUriFor } from '@/lib/images/local-image-store';
import { getProfile } from '@/lib/db/repositories/profiles.repository';
import { getClosetItems } from '@/lib/db/repositories/closet-items.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import { loadOwnedFragrancesLocally, scoreLoadedFragrancesLocally } from '@/lib/fragrances-ai/load-owned-fragrances';
import {
  buildVariantCandidates,
  classifyItemsBySlot,
  applyHatBagToggles,
  buildOutfitSlotShortlists,
  type BuilderClosetItem,
} from '@/domain/closet/closet-outfit-builder';
import {
  FORMALITY_RANK,
  resolveGarmentGroup,
  GROUP_TO_SLOTS,
  TIER_FORMALITY_TARGET,
  TRIP_DAY_TYPE_FORMALITY_TARGET,
  tierForFormalityRank,
  requiredSlotsForTier,
  weatherGates,
  type TierSlug,
} from '@/domain/closet/closet-taxonomy';
import { formatTierLabel } from '@/lib/outfit-utils';
import {
  scopeClosetItemsToWardrobe,
  CollectionCannotSupportError,
  tierCannotSupportDetail,
} from '@/lib/wardrobes/wardrobe-scope';
import { scopeGenerationItemsToAvailability, isGenerationEligible } from '@/lib/availability/generation-availability-scope';
import { getLocalDayKey } from '@/lib/week-days';
import { loadAppSettings } from '@/lib/app-settings-storage';
import type { CarePreferenceOverrides } from '@/domain/closet/garment-care-defaults';
import type { ClosetOutfitSlotShortlists } from '@/domain/ai-prompts/closet-outfits.prompts';
import {
  buildTripOutfitsPrompt,
  buildTripDayShapePrompt,
  buildTripDayChoiceSystemPrompt,
  buildRegenerateDayPrompt,
  buildTripDayVariantsChoiceUserPrompt,
} from '@/domain/ai-prompts/trips.prompts';
import {
  toIndexItem,
  enforceOuterwearCap,
  enforceFootwearCap,
  enforceTorsoLayerCompatibility,
  parseShoesCap,
  dayTypeToFormalityTier,
  mapDaySlotsToDto,
  pickAnchorForDay,
  chooseFullClosetDay,
  type AskForTripDayChoice,
  type TripBuilderItem,
} from '@/domain/trips/trips-closet-only';
import {
  tripOutfitsResponseSchema,
  tripDayShapeResponseSchema,
  tripDayChoiceResponseSchema,
  regenerateDayResponseSchema,
  buildTripDayVariantsChoiceJsonSchema,
} from '@/domain/trips/trips.schemas';
import type {
  GenerateTripDayVariantsRequest,
  GenerateTripDayVariantsResponse,
  GenerateTripOutfitsRequest,
  GenerateTripOutfitsResponse,
  RegenerateTripDayRequest,
  TripOutfitDayDto,
  UpdateTripDayAccessoriesRequest,
  UpdateTripDayAccessoriesResponse,
} from '@/domain/contracts/trips.contracts';

type ProfileRow = Awaited<ReturnType<typeof getProfile>>;

function resolveAnchorImageDataUrl(imageUrl: string): string | null {
  if (imageUrl.startsWith('data:')) return imageUrl;
  return localImageToDataUrl(imageUriFor(imageUrl));
}

function makeAskForDayChoice(onUsage?: OnUsage): AskForTripDayChoice {
  return async ({ jsonSchema, instructions, userPrompt }) => {
    try {
      const modelConfig = await resolveModelConfig();
      return await openAiClient.createStructuredResponse({
        schema: tripDayChoiceResponseSchema,
        jsonSchema,
        instructions,
        userContent: [{ type: 'input_text' as const, text: userPrompt }],
        model: modelConfig.textModel,
        feature: 'trip-generation',
        onUsage,
      });
    } catch (error) {
      console.warn('[trip-day-generation] trip day choice failed — falling back to a safe default pick', error);
      return null;
    }
  };
}

async function buildTripAnchorImageUserContent(
  request: GenerateTripOutfitsRequest,
): Promise<Array<{ type: 'input_text'; text: string } | { type: 'input_image'; image_url: string; detail?: 'low' | 'high' | 'auto' }>> {
  const anchors = request.anchors ?? [];
  const content: Array<{ type: 'input_text'; text: string } | { type: 'input_image'; image_url: string; detail?: 'low' | 'high' | 'auto' }> = [];
  for (const anchor of anchors) {
    if (!anchor.imageUrl) continue;
    const dataUrl = resolveAnchorImageDataUrl(anchor.imageUrl);
    if (!dataUrl) continue;
    content.push({ type: 'input_text', text: `Anchor image reference: [${anchor.category}] ${anchor.label}` });
    content.push({ type: 'input_image', image_url: dataUrl, detail: 'high' });
  }
  return content;
}

/** Human words for a required slot, for the cannot-support message. */
const REQUIRED_SLOT_WORDS: Record<string, string> = {
  footwear: 'shoes',
  bottoms: 'bottoms',
  primaryTop: 'a top',
  secondaryTop: 'a second layer',
  thermalLayer: 'a thermal layer',
  outerwear: 'outerwear',
  watch: 'a watch',
  sunglasses: 'sunglasses',
  hat: 'a hat',
  bag: 'a bag',
};

/**
 * C04: pre-generation check for one wardrobe-constrained tier — every
 * required slot for the tier (requiredSlotsForTier, the same list
 * chooseFullClosetDay enforces) must have at least one candidate in the
 * scoped pool. Throws CollectionCannotSupportError before any per-day
 * choice call. No-op when no wardrobe was requested. The weather layer
 * is deliberately NOT checked here: chooseFullClosetDay treats it as
 * optional-offered, never required, so a wardrobe without one still
 * assembles valid days.
 */
function assertWardrobeSupportsTier<TItem extends BuilderClosetItem>(
  scope: { collectionId: string | null; wardrobeName: string | null },
  closetItems: TItem[],
  tier: TierSlug,
  avgTempC: number | null,
): void {
  if (!scope.collectionId) return;
  const { includeThermalLayer, includeOuterwear } = weatherGates(avgTempC, tier);
  const shortlists = buildOutfitSlotShortlists({
    closetItems,
    targetFormalityRank: TIER_FORMALITY_TARGET[tier] ?? FORMALITY_RANK['Smart Casual'],
    tier,
    includeThermalLayer,
    includeOuterwear,
  });
  const missing = requiredSlotsForTier(tier)
    .filter((slot) => !(shortlists[slot]?.length ?? 0))
    .map((slot) => REQUIRED_SLOT_WORDS[slot] ?? slot);
  if (missing.length > 0) {
    throw new CollectionCannotSupportError(
      scope.collectionId,
      scope.wardrobeName!,
      tierCannotSupportDetail(formatTierLabel(tier), missing),
    );
  }
}

async function generateFullClosetTripOutfits(
  request: GenerateTripOutfitsRequest,
  profile: ProfileRow,
  database: AnyVestureDb,
  onUsage?: OnUsage,
): Promise<GenerateTripOutfitsResponse> {
  // C04: load + scope the pool BEFORE the shape call, so the per-tier
  // check below can run before any per-day choice call. The shape call
  // itself still runs first among the AI calls — the day tiers are only
  // known from its result — but no day is ever chosen from a wardrobe
  // that cannot support its tier.
  const loadedClosetItems = await getClosetItems(database);
  const scope = await scopeClosetItemsToWardrobe(loadedClosetItems, request.collectionId ?? null, database);
  const closetItems = scope.scopedItems;
  const fullItemsById = new Map(loadedClosetItems.map((item) => [item.id, item]));
  // Project Rotation Package 6 (Workstream A): availability is evaluated
  // PER DAY (each day has its own date — a garment sent out today may be
  // back well before a later day in the same trip), never once for the
  // whole trip. asOfDateKey is fixed (the moment this request runs); each
  // day below calls isGenerationEligible/scopeGenerationItemsToAvailability
  // with its own `shape.date` as forWearDateKey.
  const tripAsOfDateKey = getLocalDayKey(new Date());
  const tripCarePreferences: CarePreferenceOverrides = { dressShirtMandatoryPressing: (await loadAppSettings()).dressShirtMandatoryPressing };

  const { instructions, userContent, jsonSchema } = buildTripDayShapePrompt(request, profile, undefined);
  const modelConfig = await resolveModelConfig();
  const shapeResult = await openAiClient.createStructuredResponse({
    schema: tripDayShapeResponseSchema,
    jsonSchema,
    instructions,
    userContent,
    model: modelConfig.textModel,
    feature: 'trip-generation',
    onUsage,
  });

  // C04: pre-generation check — for every distinct tier the shape
  // decided, each required slot must have at least one candidate in the
  // scoped pool. Throws before any per-day choice call.
  if (scope.collectionId) {
    const avgTempC = request.avgHighC ?? request.avgLowC ?? null;
    const distinctTiers = [
      ...new Set(
        shapeResult.days.map((shape) =>
          request.formalityTier && request.generateOnlyDayIndex === shape.dayIndex ? request.formalityTier : shape.formalityTier,
        ),
      ),
    ];
    for (const tier of distinctTiers) {
      assertWardrobeSupportsTier(scope, closetItems, tier, avgTempC);
    }
  }

  const itemsById = new Map(closetItems.map((item) => [item.id, item]));

  const jacketsCap = Number(request.jacketsCount ?? '1');
  const shoesCap = parseShoesCap(request.shoesCount);
  let usedOuterwearTitles = request.usedOuterwear ?? [];
  let usedFootwearTitles = request.usedFootwear ?? [];

  // Loaded once, scored once per day below.
  const ownedFragrances = await loadOwnedFragrancesLocally(database);

  // C04: pinned closet anchors are explicit user pins — resolved
  // against the FULL closet, so an anchor outside the wardrobe is still
  // honoured (like the Style-a-piece exception); complements still come
  // from the scoped pool only. chooseFullClosetDay forces the pinned
  // item into its slot after cap narrowing.
  const closetAnchorItems = (request.anchors ?? [])
    .filter((anchor) => anchor.source === 'closet' && anchor.closetItemId && fullItemsById.has(anchor.closetItemId))
    .map((anchor) => fullItemsById.get(anchor.closetItemId!)!)
    .filter((item) => {
      const group = resolveGarmentGroup(item);
      return group !== 'hat' && group !== 'bag';
    });
  const usedAnchorItemIds = new Set(request.usedAnchorItemIds ?? []);
  // Project Rotation Package 7A: an explicit, per-request, never-persisted
  // escape hatch — set only by the user actively resolving a surfaced
  // pinnedAnchorConflict. Never excludes the anchor from pinning silently;
  // see the field's own doc comment on trips.contracts.ts.
  const anchorAvailabilityOverrides = new Set(request.anchorAvailabilityOverrides ?? []);

  const days: TripOutfitDayDto[] = [];
  for (const shape of shapeResult.days) {
    const formalityOverride =
      request.formalityTier && request.generateOnlyDayIndex === shape.dayIndex ? request.formalityTier : null;
    const resolvedTier = formalityOverride ?? shape.formalityTier;
    const targetFormalityRank = TIER_FORMALITY_TARGET[resolvedTier] ?? FORMALITY_RANK['Smart Casual'];
    // This day's own availability-filtered pool. Project Rotation Package
    // 7A: a garment force-pinned by the user ("definitely bring") that is
    // unavailable for this day's date is NEVER silently excluded from
    // pinning — unless the user has explicitly overridden it via
    // anchorAvailabilityOverrides, it's left out of the pinnable pool for
    // THIS call, but the exclusion is surfaced as pinnedAnchorConflict on
    // the returned day so the caller can present an actionable choice
    // (replace the anchor, remove the pin, or override) rather than the
    // anchor just quietly vanishing from the trip.
    const dayAvailableClosetItems = scopeGenerationItemsToAvailability(closetItems, tripAsOfDateKey, shape.date, tripCarePreferences);
    const dayAnchorEligibility = closetAnchorItems.map((item) => ({
      item,
      eligible: isGenerationEligible(item, tripAsOfDateKey, shape.date, tripCarePreferences) || anchorAvailabilityOverrides.has(item.id),
    }));
    const dayAvailableAnchorItems = dayAnchorEligibility.filter((entry) => entry.eligible).map((entry) => entry.item);
    const unavailableUnresolvedAnchor = dayAnchorEligibility.find((entry) => !entry.eligible)?.item ?? null;
    const pinnedItem = pickAnchorForDay({ dayIndex: shape.dayIndex, targetFormalityRank, closetAnchorItems: dayAvailableAnchorItems, usedAnchorItemIds });
    if (pinnedItem) usedAnchorItemIds.add(pinnedItem.id);
    // Only a real conflict when there's no pinned item already satisfying
    // this day (e.g. a second anchor filled the slot) — report the
    // specific unavailable anchor so the UI can name it.
    const pinnedAnchorConflict =
      !pinnedItem && unavailableUnresolvedAnchor
        ? { closetItemId: unavailableUnresolvedAnchor.id, label: unavailableUnresolvedAnchor.title }
        : null;

    const chosen = await chooseFullClosetDay({
      index: shape.dayIndex,
      closetItems: dayAvailableClosetItems,
      dayType: shape.dayType,
      formalityTier: resolvedTier,
      destination: request.destination,
      climateLabel: request.climateLabel,
      avgHighC: request.avgHighC,
      avgLowC: request.avgLowC,
      usedOuterwearTitles,
      usedFootwearTitles,
      jacketsCap,
      shoesCap,
      pinnedItem,
      specialNeeds: request.specialNeeds,
      askForDayChoice: makeAskForDayChoice(onUsage),
      buildInstructions: buildTripDayChoiceSystemPrompt,
    });
    usedOuterwearTitles = chosen.usedOuterwearTitles;
    usedFootwearTitles = chosen.usedFootwearTitles;

    days.push({
      id: `${request.tripId}-day-${shape.dayIndex}`,
      tripId: request.tripId,
      dayIndex: shape.dayIndex,
      date: shape.date,
      title: chosen.title,
      dayType: shape.dayType,
      formalityTier: resolvedTier,
      rationale: chosen.rationale,
      contextTags: shape.contextTags,
      ...mapDaySlotsToDto(chosen.bySlot, chosen.accessoryItems, resolvedTier),
      pinnedAnchorConflict,
      fragranceRecommendations: scoreLoadedFragrancesLocally(ownedFragrances, {
        season: request.dressSeason === 'summer' || request.dressSeason === 'tropical' ? 'summer' : request.dressSeason === 'winter' ? 'winter' : undefined,
        temperatureC: request.avgHighC,
        formalityTier: resolvedTier,
        outfitVibe: chosen.primaryVibe,
        varietyLevel: request.fragranceVariety,
      }),
    });
  }

  return { tripId: request.tripId, days };
}

async function regenerateFullClosetDay(
  request: RegenerateTripDayRequest,
  database: AnyVestureDb,
  onUsage?: OnUsage,
): Promise<TripOutfitDayDto> {
  const loadedClosetItems = await getClosetItems(database);
  // C04: same scoping + pre-generation check as first generation, so
  // membership changes since the original generation never silently
  // widen a regenerate to All my closet.
  const scope = await scopeClosetItemsToWardrobe(loadedClosetItems, request.collectionId ?? null, database);
  const closetItems = scope.scopedItems;

  const resolvedTier =
    request.formalityTier ?? tierForFormalityRank(TRIP_DAY_TYPE_FORMALITY_TARGET[request.dayType] ?? FORMALITY_RANK['Smart Casual']);
  assertWardrobeSupportsTier(scope, closetItems, resolvedTier, request.avgHighC ?? request.avgLowC ?? null);

  // Project Rotation Package 6 (Workstream A): availability-scope for
  // THIS day's own date — a regenerate must never silently draw an item
  // that has become unavailable for that date since the original
  // generation either.
  const regenDayAvailableClosetItems = scopeGenerationItemsToAvailability(
    closetItems,
    getLocalDayKey(new Date()),
    request.date,
    { dressShirtMandatoryPressing: (await loadAppSettings()).dressShirtMandatoryPressing },
  );

  const previousTitles = new Set(
    [...request.previousPieces, ...(request.previousShoes ? [request.previousShoes] : [])].map((t) => t.toLowerCase()),
  );
  const excludeItemIds = new Set(
    closetItems.filter((item) => previousTitles.has(item.title.toLowerCase())).map((item) => item.id),
  );

  // Project Rotation Package 7A: resolving a surfaced pinnedAnchorConflict
  // for this one day. Resolved against the FULL closet (not the
  // availability- or wardrobe-scoped pool), matching the same "an anchor
  // outside the wardrobe is still honoured" precedent generateFullClosetTripOutfits
  // already follows for its own pinned anchors.
  let pinnedItem: BuilderClosetItem | undefined;
  let pinnedAnchorConflict: { closetItemId: string; label: string } | null = null;
  if (request.anchorItemId) {
    const anchorItem = loadedClosetItems.find((item) => item.id === request.anchorItemId);
    if (anchorItem) {
      const eligible = request.anchorAvailabilityOverride || isGenerationEligible(anchorItem, getLocalDayKey(new Date()), request.date, {
        dressShirtMandatoryPressing: (await loadAppSettings()).dressShirtMandatoryPressing,
      });
      if (eligible) {
        pinnedItem = anchorItem;
        excludeItemIds.delete(anchorItem.id);
      } else {
        pinnedAnchorConflict = { closetItemId: anchorItem.id, label: anchorItem.title };
      }
    }
  }

  const chosen = await chooseFullClosetDay({
    index: 0,
    closetItems: regenDayAvailableClosetItems,
    dayType: request.dayType,
    formalityTier: resolvedTier,
    destination: request.destination,
    climateLabel: request.climateLabel,
    avgHighC: request.avgHighC,
    avgLowC: request.avgLowC,
    excludeItemIds,
    usedOuterwearTitles: [],
    usedFootwearTitles: [],
    jacketsCap: Number.MAX_SAFE_INTEGER,
    shoesCap: Number.MAX_SAFE_INTEGER,
    pinnedItem,
    askForDayChoice: makeAskForDayChoice(onUsage),
    buildInstructions: buildTripDayChoiceSystemPrompt,
  });

  // The regenerated day keeps the original day id on purpose: handleHate
  // replaces the day by id and persistDay matches by id, so a new id here
  // would show in memory but never persist (the outfit "disappears" on
  // remount). A regenerated day is an edit of the same day, not a new day.
  return {
    id: `${request.tripId}-day-${request.dayIndex}`,
    tripId: request.tripId,
    dayIndex: request.dayIndex,
    date: request.date,
    title: chosen.title,
    dayType: request.dayType,
    formalityTier: resolvedTier,
    rationale: chosen.rationale,
    contextTags: [],
    ...mapDaySlotsToDto(chosen.bySlot, chosen.accessoryItems, resolvedTier),
    pinnedAnchorConflict,
  };
}

export async function generateTripOutfitsLocally(
  request: GenerateTripOutfitsRequest,
  database: AnyVestureDb,
  onUsage?: OnUsage,
): Promise<GenerateTripOutfitsResponse> {
  const profile = await getProfile(database);

  if (request.anchorMode === 'fullCloset') {
    return generateFullClosetTripOutfits(request, profile, database, onUsage);
  }

  const { instructions, userContent, jsonSchema } = buildTripOutfitsPrompt(request, profile, undefined);
  const anchorImageContent = await buildTripAnchorImageUserContent(request);
  const modelConfig = await resolveModelConfig();

  const result = await openAiClient.createStructuredResponse({
    schema: tripOutfitsResponseSchema,
    jsonSchema,
    instructions,
    userContent: [...userContent, ...anchorImageContent],
    model: modelConfig.textModel,
    feature: 'trip-generation',
    onUsage,
  });

  const jacketsCap = Number(request.jacketsCount ?? '1');
  let usedOuterwear = request.usedOuterwear ?? [];
  const shoesCap = parseShoesCap(request.shoesCount);
  let usedFootwear = request.usedFootwear ?? [];

  // Loaded once, scored once per day below — never influences the garment
  // pieces already resolved above, purely additive.
  const ownedFragrances = await loadOwnedFragrancesLocally(database);

  const days: TripOutfitDayDto[] = result.days.map((day) => {
    const { pieces, usedOuterwear: nextUsedOuterwear } = enforceOuterwearCap(day.pieces, usedOuterwear, jacketsCap);
    usedOuterwear = nextUsedOuterwear;
    const { shoes, usedFootwear: nextUsedFootwear } = enforceFootwearCap(day.shoes, usedFootwear, shoesCap);
    usedFootwear = nextUsedFootwear;

    return {
      ...day,
      pieces,
      shoes,
      id: `${request.tripId}-day-${day.dayIndex}`,
      tripId: request.tripId,
      bag: day.bag ?? null,
      accessories: day.accessories ?? [],
      closetItemIds: undefined,
      fragranceRecommendations: scoreLoadedFragrancesLocally(ownedFragrances, {
        season: request.dressSeason === 'summer' || request.dressSeason === 'tropical' ? 'summer' : request.dressSeason === 'winter' ? 'winter' : undefined,
        temperatureC: request.avgHighC,
        formalityTier: dayTypeToFormalityTier(day.dayType),
        outfitVibe: day.primaryVibe,
        varietyLevel: request.fragranceVariety,
      }),
    };
  });

  return { tripId: request.tripId, days };
}

export async function regenerateTripDayLocally(
  request: RegenerateTripDayRequest,
  database: AnyVestureDb,
  onUsage?: OnUsage,
): Promise<TripOutfitDayDto> {
  if (request.isFullCloset) {
    return regenerateFullClosetDay(request, database, onUsage);
  }

  const profile = await getProfile(database);
  const { instructions, userContent, jsonSchema } = buildRegenerateDayPrompt(request, profile, undefined);
  const modelConfig = await resolveModelConfig();

  const result = await openAiClient.createStructuredResponse({
    schema: regenerateDayResponseSchema,
    jsonSchema,
    instructions,
    userContent,
    model: modelConfig.textModel,
    feature: 'trip-generation',
    onUsage,
  });

  // Same stable-id rule as regenerateFullClosetDay above: a regenerated
  // day is an edit of the same day, so it keeps the original id.
  return {
    ...result.day,
    id: `${request.tripId}-day-${request.dayIndex}`,
    tripId: request.tripId,
    bag: result.day.bag ?? null,
    accessories: result.day.accessories ?? [],
    closetItemIds: undefined,
  };
}

export async function generateTripDayVariantsLocally(
  request: GenerateTripDayVariantsRequest,
  database: AnyVestureDb,
  onUsage?: OnUsage,
): Promise<GenerateTripDayVariantsResponse> {
  const loadedClosetItems = await getClosetItems(database);
  // C04: swap candidates come from the wardrobe only. Kept/swapped ids
  // are validated against the SCOPED pool: a day piece that left the
  // wardrobe fails honestly ('no longer matches your closet') instead
  // of being silently dropped or kept from outside the wardrobe.
  const scope = await scopeClosetItemsToWardrobe(loadedClosetItems, request.collectionId ?? null, database);
  const closetItems = scope.scopedItems;
  const itemsById = new Map(closetItems.map((item) => [item.id, item]));

  const validKeepIds = request.keepItemIds.filter((id) => itemsById.has(id));
  const validSwapIds = request.swapItemIds.filter((id) => itemsById.has(id));
  if (scope.collectionId && (validKeepIds.length !== request.keepItemIds.length || validSwapIds.length !== request.swapItemIds.length)) {
    throw new Error('This day no longer matches your closet.');
  }
  if (validSwapIds.length === 0) {
    throw new Error('Select 1 or 2 items from this day to swap.');
  }

  const resolvedTier =
    request.formalityTier ?? tierForFormalityRank(TRIP_DAY_TYPE_FORMALITY_TARGET[request.dayType] ?? FORMALITY_RANK['Smart Casual']);
  const targetFormalityRank = TIER_FORMALITY_TARGET[resolvedTier] ?? FORMALITY_RANK['Smart Casual'];
  const excludeIds = new Set([...validKeepIds, ...validSwapIds]);

  // Project Rotation Package 6 (Workstream A, enforcement point 1):
  // availability-scope the SWAP CANDIDATE pool only, for THIS day's own
  // date — kept pieces (validKeepIds) are the user's own prior choice,
  // not a new model pick, so their availability stays a planned-outfit-
  // conflict concern (same reasoning as Build-from-closet variations).
  const dayAvailableClosetItems = scopeGenerationItemsToAvailability(
    closetItems,
    getLocalDayKey(new Date()),
    request.date,
    { dressShirtMandatoryPressing: (await loadAppSettings()).dressShirtMandatoryPressing },
  );

  const slots: string[] = [];
  const idsBySlot: Record<string, string[]> = {};
  const swapShortlists: ClosetOutfitSlotShortlists = {};

  for (const swapId of validSwapIds) {
    const originalItem = itemsById.get(swapId)!;
    const group = resolveGarmentGroup(originalItem);
    const slot = group ? GROUP_TO_SLOTS[group]?.[0] : undefined;
    if (!slot) continue;
    const candidates = buildVariantCandidates(originalItem, dayAvailableClosetItems, targetFormalityRank, excludeIds);
    if (candidates.length === 0) continue;
    slots.push(slot);
    idsBySlot[slot] = candidates.map((item) => item.id);
    swapShortlists[slot] = candidates.map(toIndexItem);
  }

  if (slots.length === 0) {
    throw new Error('Your closet does not have another item in the same category to swap in.');
  }

  const keepItems = validKeepIds.map((id) => toIndexItem(itemsById.get(id)!));

  const userPrompt = buildTripDayVariantsChoiceUserPrompt({
    dayIndex: request.dayIndex,
    dayType: request.dayType,
    keepItems,
    swapShortlists,
    destination: request.destination,
    climateLabel: request.climateLabel,
    avgHighC: request.avgHighC,
  });

  const modelConfig = await resolveModelConfig();
  const aiResult = await openAiClient.createStructuredResponse({
    schema: tripDayChoiceResponseSchema,
    jsonSchema: buildTripDayVariantsChoiceJsonSchema({ slots, requiredSlots: slots, idsBySlot, accessoryIds: [], maxCount: 5 }),
    instructions: buildTripDayChoiceSystemPrompt(),
    userContent: [{ type: 'input_text' as const, text: userPrompt }],
    model: modelConfig.textModel,
    feature: 'trip-generation',
    onUsage,
  });

  const validIdSets = new Map(Object.entries(idsBySlot).map(([slot, ids]) => [slot, new Set(ids)]));
  const seenKeys = new Set<string>();
  const variants: TripOutfitDayDto[] = [];

  for (const day of aiResult.days) {
    const chosenEntries = Object.entries(day.chosenIds).filter((entry): entry is [string, string] => entry[1] !== null);
    const valid = chosenEntries.length > 0 && chosenEntries.every(([slot, id]) => validIdSets.get(slot)?.has(id));
    if (!valid) continue;

    const swapIds = chosenEntries.map(([, id]) => id);
    if (new Set(swapIds).size !== swapIds.length) continue;

    const itemIds = [...validKeepIds, ...swapIds];
    const key = [...itemIds].sort().join('|');
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const { bySlot, accessoryItems } = classifyItemsBySlot(itemIds, itemsById);
    // F7: re-validate the FULL resulting composition (kept pieces + the
    // new swap choice), not the replacement alone — the kept pieces
    // (validKeepIds) are never the ones dropped if a conflict is found.
    enforceTorsoLayerCompatibility(bySlot, new Set(requiredSlotsForTier(resolvedTier)), new Set(validKeepIds));
    variants.push({
      id: `${request.tripId}-day-${request.dayIndex}-v${Date.now()}-${variants.length}`,
      tripId: request.tripId,
      dayIndex: request.dayIndex,
      date: request.date,
      title: day.title,
      dayType: request.dayType,
      formalityTier: resolvedTier,
      rationale: day.rationale,
      contextTags: [],
      ...mapDaySlotsToDto(bySlot, accessoryItems, resolvedTier),
    });
  }

  if (variants.length === 0) {
    throw new Error('Could not generate variants for that day. Please try again.');
  }

  return { variants };
}

export async function updateTripDayAccessoriesLocally(
  request: UpdateTripDayAccessoriesRequest,
  database: AnyVestureDb,
): Promise<UpdateTripDayAccessoriesResponse> {
  const closetItems = await getClosetItems(database);
  const itemsById = new Map(closetItems.map((item) => [item.id, item]));

  const validItemIds = request.itemIds.filter((id) => itemsById.has(id));
  if (validItemIds.length < 2) {
    throw new Error('This day no longer matches your closet.');
  }

  const tier =
    request.formalityTier ?? tierForFormalityRank(TRIP_DAY_TYPE_FORMALITY_TARGET[request.dayType] ?? FORMALITY_RANK['Smart Casual']);
  const targetFormalityRank = TIER_FORMALITY_TARGET[tier] ?? FORMALITY_RANK['Smart Casual'];
  const itemIds = applyHatBagToggles({
    itemIds: validItemIds,
    itemsById,
    closetItems,
    tier,
    targetFormalityRank,
    includeHat: request.includeHat,
    includeBag: request.includeBag,
  });

  const { bySlot, accessoryItems } = classifyItemsBySlot(itemIds, itemsById);
  return mapDaySlotsToDto(bySlot, accessoryItems, tier);
}

export { dayTypeToFormalityTier };
