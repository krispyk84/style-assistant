import { openAiClient } from '../../ai/openai-client.js';
import { buildModelImageInput, resolveImageUrlForAI } from '../../ai/image-input.js';
import {
  buildTripOutfitsPrompt,
  buildTripDaySketchPrompt,
  buildRegenerateDayPrompt,
  buildTripDayShapePrompt,
  buildTripDayChoiceSystemPrompt,
  buildTripDayVariantsChoiceUserPrompt,
} from '../../ai/prompts/trips.prompts.js';
import type { ClosetOutfitIndexItem, ClosetOutfitSlotShortlists } from '../../ai/prompts/closet-outfits.prompts.js';
import { buildSubjectRenderingBrief } from '../../ai/body-type-severity.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { describeError, HttpError } from '../../lib/http-error.js';
import { profileRepository } from '../profile/profile.repository.js';
import { loadOwnedFragrances, scoreLoadedFragrances } from '../fragrances/fragrance-recommendation-integration.js';
import { buildClosetIndex } from '../closet/closet-index.js';
import { closetRepository } from '../closet/closet.repository.js';
import {
  buildVariantCandidates,
  classifyItemsBySlot,
  applyHatBagToggles,
} from '../closet/closet-outfit-builder.js';
import {
  FORMALITY_RANK,
  resolveGarmentGroup,
  GROUP_TO_SLOTS,
  TIER_FORMALITY_TARGET,
  TRIP_DAY_TYPE_FORMALITY_TARGET,
  tierForFormalityRank,
  weatherGates,
} from '../closet/closet-taxonomy.js';
import { uploadsRepository } from '../uploads/uploads.repository.js';
import { styleGuideService } from '../style-guides/style-guide.service.js';
import {
  regenerateDayResponseSchema,
  tripOutfitsResponseSchema,
  tripDayShapeResponseSchema,
  tripDayChoiceResponseSchema,
  buildTripDayVariantsChoiceJsonSchema,
} from './trips.schemas.js';
import {
  toIndexItem,
  dedupeById,
  enforceOuterwearCap,
  enforceFootwearCap,
  parseShoesCap,
  dayTypeToFormalityTier,
  mapDaySlotsToDto,
  pickAnchorForDay,
  chooseFullClosetDay,
  type AskForTripDayChoice,
} from '@vesture/domain/trips/trips-closet-only.js';
import type {
  GenerateTripDayVariantsRequest,
  GenerateTripDayVariantsResponse,
  GenerateTripOutfitsRequest,
  GenerateTripOutfitsResponse,
  RegenerateTripDayRequest,
  TripOutfitDayDto,
  UpdateTripDayAccessoriesRequest,
  UpdateTripDayAccessoriesResponse,
} from '../../contracts/trips.contracts.js';
import type { InputContent } from '../../ai/openai-request-builder.js';

export type BuilderItem = Awaited<ReturnType<typeof closetRepository.getItems>>[number];
type BuilderProfile = Awaited<ReturnType<typeof profileRepository.findByUserId>>;

// Local-first migration: pickAnchorForDay now lives in
// domain/trips/trips-closet-only.ts (shared with the on-device port) —
// re-exported so existing imports of it from this file keep working
// unchanged (see __tests__/pick-anchor-for-day.test.ts).
export { pickAnchorForDay };

// Local-first migration: the fullCloset day-choice AI call is the one piece
// of chooseFullClosetDay that can't be shared verbatim (different auth/
// client shape per platform) — injected here, everything else (shortlist
// building, cap narrowing, response validation, fallback) now lives in
// domain/trips/trips-closet-only.ts, shared with the on-device port.
function makeAskForDayChoice(supabaseUserId: string): AskForTripDayChoice {
  return async ({ jsonSchema, instructions, userPrompt }) => {
    try {
      return await openAiClient.createStructuredResponse({
        schema: tripDayChoiceResponseSchema,
        jsonSchema,
        instructions,
        userContent: [{ type: 'input_text' as const, text: userPrompt }],
        supabaseUserId,
        feature: 'trip-generation',
      });
    } catch (error) {
      const { code } = describeError(error);
      logger.warn({ errorCode: code, error }, 'Trip day choice failed — falling back to a safe default pick');
      return null;
    }
  };
}

async function generateFullClosetTripOutfits(
  request: GenerateTripOutfitsRequest,
  profile: BuilderProfile,
  supabaseUserId: string,
): Promise<GenerateTripOutfitsResponse> {
  const styleGuideContext = await styleGuideService.retrieveGuidance({
    task: 'trip-generation',
    query: buildTripGenerationStyleGuideQuery(request, profile),
  });

  const { instructions, userContent, jsonSchema } = buildTripDayShapePrompt(request, profile, styleGuideContext?.promptContext);
  const shapeResult = await openAiClient.createStructuredResponse({
    schema: tripDayShapeResponseSchema,
    jsonSchema,
    instructions,
    userContent,
    supabaseUserId,
    feature: 'trip-generation',
  });

  const { itemsById } = await buildClosetIndex(supabaseUserId);
  const closetItems = [...itemsById.values()];

  const jacketsCap = Number(request.jacketsCount ?? '1');
  const shoesCap = parseShoesCap(request.shoesCount);
  let usedOuterwearTitles = request.usedOuterwear ?? [];
  let usedFootwearTitles = request.usedFootwear ?? [];

  // Closet-sourced "definitely bring" anchors ("Add from closet" chips on the
  // trip form) — these must actually get scheduled somewhere across the
  // trip, not silently dropped once fullCloset mode is on. usedAnchorItemIds
  // is threaded the same way as the outerwear/footwear caps, since real
  // generation is one day per HTTP request (progressive), not one batched call.
  // Hat/bag anchors are excluded from pinning — those stay strictly opt-in
  // via the per-day "Add hat"/"Add bag" toggle regardless of "definitely
  // bring" status; packing an item isn't the same as it being worn/rendered.
  const closetAnchorItems = (request.anchors ?? [])
    .filter((anchor) => anchor.source === 'closet' && anchor.closetItemId && itemsById.has(anchor.closetItemId))
    .map((anchor) => itemsById.get(anchor.closetItemId!)!)
    .filter((item) => {
      const group = resolveGarmentGroup(item);
      return group !== 'hat' && group !== 'bag';
    });
  const usedAnchorItemIds = new Set(request.usedAnchorItemIds ?? []);

  // Loaded once (spec section 36), scored once per day below.
  const ownedFragrances = await loadOwnedFragrances(supabaseUserId);

  // Sequential, not parallel — the outerwear/footwear cap must be threaded
  // day-by-day in order (each day narrows or updates the running "used" list
  // the next day reads).
  const days: TripOutfitDayDto[] = [];
  for (const shape of shapeResult.days) {
    // The user's per-day formality picker (trip form, defaults to 'casual')
    // is authoritative for the day it targets — a direct choice, not a
    // suggestion for the model to weigh. Falls back to the model's own
    // shape-decided formality (itself informed by dayType + any freeform
    // notes) when no override was sent for this specific day.
    const formalityOverride =
      request.formalityTier && request.generateOnlyDayIndex === shape.dayIndex ? request.formalityTier : null;
    const resolvedTier = formalityOverride ?? shape.formalityTier;
    const targetFormalityRank = TIER_FORMALITY_TARGET[resolvedTier] ?? FORMALITY_RANK['Smart Casual'];
    const pinnedItem = pickAnchorForDay({ dayIndex: shape.dayIndex, targetFormalityRank, closetAnchorItems, usedAnchorItemIds });
    if (pinnedItem) usedAnchorItemIds.add(pinnedItem.id);

    const chosen = await chooseFullClosetDay({
      index: shape.dayIndex,
      closetItems,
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
      askForDayChoice: makeAskForDayChoice(supabaseUserId),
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
      fragranceRecommendations: scoreLoadedFragrances(ownedFragrances, {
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
  supabaseUserId: string,
): Promise<TripOutfitDayDto> {
  const { itemsById } = await buildClosetIndex(supabaseUserId);
  const closetItems = [...itemsById.values()];

  // "Do NOT repeat the previous outfit" — we only have the previous day's
  // display text (not real ids), so exclude any real item whose title
  // matches one of those strings, guaranteeing a genuinely different
  // shortlist rather than trusting the model to avoid it by chance.
  const previousTitles = new Set(
    [...request.previousPieces, ...(request.previousShoes ? [request.previousShoes] : [])].map((t) => t.toLowerCase()),
  );
  const excludeItemIds = new Set(
    closetItems.filter((item) => previousTitles.has(item.title.toLowerCase())).map((item) => item.id),
  );

  // Preserve the day's originally-decided formality across regeneration
  // rather than re-deriving it from dayType, which could silently drop a
  // user override the day was actually generated with.
  const resolvedTier =
    request.formalityTier ?? tierForFormalityRank(TRIP_DAY_TYPE_FORMALITY_TARGET[request.dayType] ?? FORMALITY_RANK['Smart Casual']);

  const chosen = await chooseFullClosetDay({
    index: 0,
    closetItems,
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
    askForDayChoice: makeAskForDayChoice(supabaseUserId),
    buildInstructions: buildTripDayChoiceSystemPrompt,
  });

  // The regenerated day keeps the original day id on purpose: the client
  // replaces and persists the day by id, so a new id would show in memory
  // but never persist (the outfit "disappears" on remount).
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
  };
}

export const tripsService = {
  async generateTripOutfits(
    request: GenerateTripOutfitsRequest,
    supabaseUserId: string,
  ): Promise<GenerateTripOutfitsResponse> {
    const profile = request.profileId
      ? await profileRepository.findById(request.profileId)
      : await profileRepository.findByUserId(supabaseUserId);

    if (request.anchorMode === 'fullCloset') {
      return generateFullClosetTripOutfits(request, profile, supabaseUserId);
    }

    const styleGuideContext = await styleGuideService.retrieveGuidance({
      task: 'trip-generation',
      query: buildTripGenerationStyleGuideQuery(request, profile),
    });

    const { instructions, userContent, jsonSchema } = buildTripOutfitsPrompt(request, profile, styleGuideContext?.promptContext);
    const anchorImageContent = await buildTripAnchorImageContent(request);

    const result = await openAiClient.createStructuredResponse({
      schema: tripOutfitsResponseSchema,
      jsonSchema,
      instructions,
      userContent: [...userContent, ...anchorImageContent],
      supabaseUserId,
      feature: 'trip-generation',
    });

    const jacketsCap = Number(request.jacketsCount ?? '1');
    let usedOuterwear = request.usedOuterwear ?? [];
    const shoesCap = parseShoesCap(request.shoesCount);
    let usedFootwear = request.usedFootwear ?? [];

    // Loaded once (spec section 36), scored once per day below — never
    // influences the garment pieces already resolved above, purely additive.
    const ownedFragrances = await loadOwnedFragrances(supabaseUserId);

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
        fragranceRecommendations: scoreLoadedFragrances(ownedFragrances, {
          season: request.dressSeason === 'summer' || request.dressSeason === 'tropical' ? 'summer' : request.dressSeason === 'winter' ? 'winter' : undefined,
          temperatureC: request.avgHighC,
          formalityTier: dayTypeToFormalityTier(day.dayType),
          outfitVibe: day.primaryVibe,
          varietyLevel: request.fragranceVariety,
        }),
      };
    });

    return { tripId: request.tripId, days };
  },

  async startDaySketchJob(params: {
    destination: string;
    dayTitle: string;
    climateLabel: string;
    pieces: string[];
    shoes: string;
    accessories: string[];
    bag?: string | null;
    profileId?: string;
    supabaseUserId: string;
  }): Promise<string> {
    const job = await closetRepository.createSketchJob();
    generateDaySketch(job.id, params).catch((error) => {
      logger.error({ jobId: job.id, error }, '[trip-sketch] Sketch job crashed outside its own error handling');
    });
    return job.id;
  },

  async regenerateDay(
    request: RegenerateTripDayRequest,
    supabaseUserId: string,
  ): Promise<TripOutfitDayDto> {
    if (request.isFullCloset) {
      return regenerateFullClosetDay(request, supabaseUserId);
    }

    const profile = request.profileId
      ? await profileRepository.findById(request.profileId)
      : await profileRepository.findByUserId(supabaseUserId);

    const styleGuideContext = await styleGuideService.retrieveGuidance({
      task: 'trip-generation',
      query: buildTripRegenerationStyleGuideQuery(request, profile),
    });
    const { instructions, userContent, jsonSchema } = buildRegenerateDayPrompt(request, profile, styleGuideContext?.promptContext);

    const result = await openAiClient.createStructuredResponse({
      schema: regenerateDayResponseSchema,
      jsonSchema,
      instructions,
      userContent,
      supabaseUserId,
      feature: 'trip-generation',
    });

    // Same stable-id rule as the full-closet regenerate above.
    return {
      ...result.day,
      id: `${request.tripId}-day-${request.dayIndex}`,
      tripId: request.tripId,
      bag: result.day.bag ?? null,
      accessories: result.day.accessories ?? [],
      closetItemIds: undefined,
    };
  },

  async generateDayVariants(
    request: GenerateTripDayVariantsRequest,
    supabaseUserId: string,
  ): Promise<GenerateTripDayVariantsResponse> {
    const { itemsById } = await buildClosetIndex(supabaseUserId);
    const closetItems = [...itemsById.values()];

    const validKeepIds = request.keepItemIds.filter((id) => itemsById.has(id));
    const validSwapIds = request.swapItemIds.filter((id) => itemsById.has(id));
    if (validSwapIds.length === 0) {
      throw new HttpError(422, 'INVALID_SWAP_ITEMS', 'Select 1 or 2 items from this day to swap.');
    }

    // Preserve the day's originally-decided formality rather than re-deriving
    // it from dayType, which could silently drop a user override.
    const resolvedTier =
      request.formalityTier ?? tierForFormalityRank(TRIP_DAY_TYPE_FORMALITY_TARGET[request.dayType] ?? FORMALITY_RANK['Smart Casual']);
    const targetFormalityRank = TIER_FORMALITY_TARGET[resolvedTier] ?? FORMALITY_RANK['Smart Casual'];
    const excludeIds = new Set([...validKeepIds, ...validSwapIds]);

    // Each swap slot is constrained to the SAME garment group as the item
    // being replaced — a shoe swap only ever offers other shoes. The
    // shortlist is generous so the model can reason about which real
    // replacement actually coordinates with the kept pieces.
    const slots: string[] = [];
    const idsBySlot: Record<string, string[]> = {};
    const swapShortlists: ClosetOutfitSlotShortlists = {};

    for (const swapId of validSwapIds) {
      const originalItem = itemsById.get(swapId)!;
      const group = resolveGarmentGroup(originalItem);
      const slot = group ? GROUP_TO_SLOTS[group]?.[0] : undefined;
      if (!slot) continue;
      const candidates = buildVariantCandidates(originalItem, closetItems, targetFormalityRank, excludeIds);
      if (candidates.length === 0) continue;
      slots.push(slot);
      idsBySlot[slot] = candidates.map((item) => item.id);
      swapShortlists[slot] = candidates.map(toIndexItem);
    }

    if (slots.length === 0) {
      throw new HttpError(502, 'TRIP_DAY_VARIANTS_INVALID', 'Your closet does not have another item in the same category to swap in.');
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

    const aiResult = await openAiClient.createStructuredResponse({
      schema: tripDayChoiceResponseSchema,
      jsonSchema: buildTripDayVariantsChoiceJsonSchema({ slots, requiredSlots: slots, idsBySlot, accessoryIds: [], maxCount: 5 }),
      instructions: buildTripDayChoiceSystemPrompt(),
      userContent: [{ type: 'input_text' as const, text: userPrompt }],
      supabaseUserId,
      feature: 'trip-generation',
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
      throw new HttpError(502, 'TRIP_DAY_VARIANTS_INVALID', 'Could not generate variants for that day. Please try again.');
    }

    return { variants };
  },

  async updateDayAccessories(
    request: UpdateTripDayAccessoriesRequest,
    supabaseUserId: string,
  ): Promise<UpdateTripDayAccessoriesResponse> {
    const { itemsById } = await buildClosetIndex(supabaseUserId);
    const closetItems = [...itemsById.values()];

    const validItemIds = request.itemIds.filter((id) => itemsById.has(id));
    if (validItemIds.length < 2) {
      throw new HttpError(422, 'INVALID_BASE_OUTFIT', 'This day no longer matches your closet.');
    }

    // Preserve the day's originally-decided formality rather than re-deriving
    // it from dayType, which could silently drop a user override.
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
  },

  async getDaySketchStatus(jobId: string) {
    const job = await closetRepository.getSketchJob(jobId);
    if (!job) return { sketchStatus: 'failed' as const, sketchImageUrl: null };

    if (job.status === 'ready' && job.sketchStorageKey) {
      const url = `${env.STORAGE_PUBLIC_BASE_URL}/media/${job.sketchStorageKey}`;
      return { sketchStatus: 'ready' as const, sketchImageUrl: url };
    }

    return {
      sketchStatus: (job.status === 'pending' ? 'pending' : 'failed') as 'pending' | 'failed',
      sketchImageUrl: null,
    };
  },
};

type StyleGuideProfile = {
  gender?: string | null;
  stylePreference?: string | null;
  fitPreference?: string | null;
} | null;

function formatStyleGuideProfileQuery(profile: StyleGuideProfile) {
  return [
    profile?.gender === 'woman' ? 'womenswear travel styling guidance' : 'menswear travel styling guidance',
    profile?.stylePreference ? `user style preference: ${profile.stylePreference}` : null,
    profile?.fitPreference ? `user fit preference: ${profile.fitPreference}` : null,
  ];
}

function buildTripGenerationStyleGuideQuery(
  request: GenerateTripOutfitsRequest,
  profile: StyleGuideProfile,
) {
  return [
    ...formatStyleGuideProfileQuery(profile),
    `destination: ${request.destination}, ${request.country}`,
    `purpose: ${request.purposes.join(', ') || 'Leisure'}`,
    `style vibe: ${request.styleVibe}`,
    `climate: ${request.climateLabel}`,
    request.dressSeason ? `season: ${request.dressSeason}` : null,
    request.packingTag ? `packing weather tag: ${request.packingTag}` : null,
    request.activities ? `activities: ${request.activities}` : null,
    request.dressCode ? `dress code: ${request.dressCode}` : null,
    request.anchors?.length
      ? `anchor pieces: ${request.anchors.map((anchor) => `${anchor.category} ${anchor.label}`).join('; ')}`
      : null,
  ].filter(Boolean).join(' | ');
}

function buildTripRegenerationStyleGuideQuery(
  request: Pick<RegenerateTripDayRequest, 'destination' | 'country' | 'dayType' | 'styleVibe' | 'climateLabel' | 'activities' | 'dressCode' | 'purposes'>,
  profile: StyleGuideProfile,
) {
  return [
    ...formatStyleGuideProfileQuery(profile),
    `destination: ${request.destination}, ${request.country}`,
    `day type: ${request.dayType}`,
    `style vibe: ${request.styleVibe}`,
    `climate: ${request.climateLabel}`,
    request.activities ? `activities: ${request.activities}` : null,
    request.dressCode ? `dress code: ${request.dressCode}` : null,
    request.purposes.length ? `purpose: ${request.purposes.join(', ')}` : null,
  ].filter(Boolean).join(' | ');
}

async function buildTripAnchorImageContent(request: GenerateTripOutfitsRequest): Promise<InputContent[]> {
  const anchors = request.anchors ?? [];
  if (anchors.length === 0) return [];

  const content: InputContent[] = [];

  for (const anchor of anchors) {
    if (anchor.uploadedImageId) {
      const uploadedImage = await uploadsRepository.findById(anchor.uploadedImageId);
      if (uploadedImage) {
        content.push({ type: 'input_text', text: `Anchor image reference: [${anchor.category}] ${anchor.label}` });
        content.push(await buildModelImageInput(uploadedImage));
        continue;
      }
    }

    if (anchor.imageUrl) {
      const imageInput = await resolveImageUrlForAI(anchor.imageUrl);
      if (imageInput) {
        content.push({ type: 'input_text', text: `Anchor image reference: [${anchor.category}] ${anchor.label}` });
        content.push(imageInput);
      }
    }
  }

  return content;
}

// ── Background sketch generation ──────────────────────────────────────────────

async function generateDaySketch(
  jobId: string,
  params: {
    destination: string;
    dayTitle: string;
    climateLabel: string;
    pieces: string[];
    shoes: string;
    accessories: string[];
    bag?: string | null;
    profileId?: string;
    supabaseUserId: string;
  },
): Promise<void> {
  try {
    const profile = params.profileId
      ? await profileRepository.findById(params.profileId)
      : await profileRepository.findByUserId(params.supabaseUserId);

    // Same identity-reference resolution as closet-outfits.service.ts's
    // attachSketchJobs — a real, previously-confirmed gap: trip-day sketches
    // never resolved or attached the user's headshot at all, unlike every
    // other personalized generation workflow.
    const headshotImageUrl = (profile as { headshotImageUrl?: string | null } | null)?.headshotImageUrl ?? null;

    const subjectBrief = profile
      ? buildSubjectRenderingBrief({
          gender: profile.gender,
          heightCm: profile.heightCm,
          weightKg: profile.weightKg,
          bodyType: (profile as any).bodyType ?? null,
          weightDistribution: (profile as any).weightDistribution ?? null,
          fitTendency: (profile as any).fitTendency ?? null,
          hasIdentityReference: Boolean(headshotImageUrl),
        }).block
      : 'slim neutral fashion figure';

    const prompt = buildTripDaySketchPrompt({
      destination: params.destination,
      dayTitle: params.dayTitle,
      climateLabel: params.climateLabel,
      pieces: params.pieces,
      shoes: params.shoes,
      accessories: params.accessories,
      bag: params.bag,
      subjectBrief,
      hasIdentityReference: Boolean(headshotImageUrl),
    });

    const generatedImage = await openAiClient.generateImage({
      prompt,
      model: env.OPENAI_OUTFIT_SKETCH_MODEL,
      size: '1024x1536',
      quality: env.OPENAI_OUTFIT_SKETCH_QUALITY,
      outputFormat: 'jpeg',
      supabaseUserId: params.supabaseUserId,
      feature: 'trip-sketch',
      styleRefImageUrls: headshotImageUrl ? [headshotImageUrl] : undefined,
      logContext: { jobId },
    });

    const storageKey = `closet-sketch/trip-${jobId}.jpg`;
    const imageBuffer = generatedImage.data;

    await closetRepository.updateSketchJob(jobId, {
      status: 'ready',
      sketchStorageKey: storageKey,
      sketchMimeType: 'image/jpeg',
      sketchImageData: imageBuffer,
    });

    logger.info({ jobId }, '[trip-sketch] Sketch generated successfully');
  } catch (err) {
    const { code, message } = describeError(err);
    logger.error({ jobId, errorCode: code, err }, '[trip-sketch] Sketch generation failed');
    await closetRepository
      .updateSketchJob(jobId, { status: 'failed', sketchErrorCode: code, sketchErrorMessage: message })
      .catch((updateError) => {
        logger.error({ jobId, updateError }, '[trip-sketch] Failed to persist sketch failure status — job left stuck');
      });
  }
}
