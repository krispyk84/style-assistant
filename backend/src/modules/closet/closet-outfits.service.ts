import { randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { HttpError, describeError } from '../../lib/http-error.js';
import { runWithConcurrencyLimit } from '../../lib/concurrency-limit.js';
import { openAiClient } from '../../ai/openai-client.js';
import { buildSubjectRenderingBrief } from '../../ai/body-type-severity.js';
import {
  buildClosetOutfitsChoiceSystemPrompt,
  buildClosetOutfitsChoiceUserPrompt,
  buildClosetOutfitVariationsChoiceUserPrompt,
  type ClosetOutfitIndexItem,
  type ClosetOutfitSlotShortlists,
  type ClosetOutfitVarietyContext,
} from '../../ai/prompts/closet-outfits.prompts.js';
import { buildClosetOutfitSketchPrompt } from '../../ai/prompts/closet-outfit-sketch.prompts.js';
import { storageProvider } from '../../storage/index.js';
import { profileRepository } from '../profile/profile.repository.js';
import { loadOwnedFragrances, scoreLoadedFragrances, type FragranceRecommendationDto } from '../fragrances/fragrance-recommendation-integration.js';
import type { FragranceVibe } from '../fragrances/fragrance-types.js';
import { seasonalTrendsService } from '../seasonal-trends/seasonal-trends.service.js';
import { trendFeedbackService } from '../seasonal-trends/trend-feedback.service.js';
import type { FashionGender } from '../seasonal-trends/seasonal-trends.repository.js';
import type { Hemisphere } from '../seasonal-trends/season-math.js';
import { buildClosetIndex } from './closet-index.js';
import { closetRepository } from './closet.repository.js';
import { mapClosetItem } from './closet-response-mapper.js';
import {
  buildClosetOutfitsChoiceResponseSchema,
  buildClosetOutfitsChoiceJsonSchema,
  buildClosetOutfitVariationsChoiceJsonSchema,
} from './closet.schemas.js';
import {
  applyHatBagToggles,
  buildAccessoryShortlist,
  buildFrameworkBreakdown,
  buildOutfitSlotShortlists,
  buildVariantCandidates,
  classifyItemsBySlot,
  type FrameworkBreakdown,
} from './closet-outfit-builder.js';
import {
  FORMALITY_RANK,
  resolveGarmentGroup,
  GROUP_TO_SLOTS,
  requiredSlotsForTier,
  TIER_FORMALITY_TARGET,
  tierForFormalityRank,
  weatherGates,
  type OutfitSlot,
  type TierSlug,
} from './closet-taxonomy.js';
import { resolveChoiceOutfits, ensureFootwearPresent, diagnoseChoiceOutfits, type ChoiceOutfit } from '@vesture/domain/closet/closet-outfit-resolution.js';
import type {
  GenerateClosetOutfitsPayload,
  GenerateClosetOutfitVariationsPayload,
  UpdateClosetOutfitAccessoriesPayload,
} from './closet.validation.js';

function fashionGenderForProfile(gender: string | null | undefined): FashionGender {
  return gender === 'woman' ? 'womenswear' : 'menswear';
}

async function loadSeasonalTrends(supabaseUserId: string, hemisphere?: Hemisphere) {
  if (!hemisphere) return null;
  const profile = await profileRepository.findByUserId(supabaseUserId);
  const fashionGender = fashionGenderForProfile(profile?.gender);
  const [result, feedbackMap] = await Promise.all([
    seasonalTrendsService.getCurrentTrendProfile(fashionGender, hemisphere),
    trendFeedbackService.getFeedbackMap(supabaseUserId, fashionGender),
  ]);
  if (!result) return null;
  return { ...result, feedbackMap };
}

// Mirrors lib/closet-readiness.ts's MIN_TOTAL_ITEMS — that client-side gate
// is what actually stops a request from being made with an unusable closet;
// this is a server-side backstop in case a client ever skips that check.
const MIN_WARDROBE_SIZE = 10;
const TARGET_OUTFIT_COUNT = 5;
// Bounds actual concurrent generations (not just start times) — each
// image-generation call holds a full image buffer in memory for its
// duration; too much real concurrency across requests is what tripped the
// server's memory limit on the trend-sketch side, so this mirrors that fix.
const SKETCH_GENERATION_CONCURRENCY = 3;
// Two batches' worth of outfits (a base 5 + a variations 5) — wide enough to
// meaningfully steer the model away from repeats, narrow enough that older
// generations stop suppressing an item forever.
const RECENT_OUTFITS_FOR_VARIETY = 10;

type MappedClosetItem = ReturnType<typeof mapClosetItem>;
type BuilderItem = Awaited<ReturnType<typeof closetRepository.getItems>>[number];

type ResolvedOutfit = {
  id: string;
  title: string;
  whyItWorks: string;
  items: MappedClosetItem[];
  framework: FrameworkBreakdown;
  feedbackId: string;
  feedback: 'love' | 'hate' | null;
  sketchJobId: string;
  sketchStatus: 'pending' | 'ready' | 'failed';
  sketchImageUrl: string | null;
  /** The outfit's own vibe classification (generateOutfits only — generateOutfitVariations' schema doesn't ask for it) — used to score fragranceRecommendations below, not sent to the client as its own field. */
  primaryVibe?: FragranceVibe;
  /** Additive, optional — old clients/results without this field remain fully valid. Up to 3, ranked best-first; empty/absent whenever the user owns no eligible fragrances. */
  fragranceRecommendations?: FragranceRecommendationDto[];
};

async function loadIndex(supabaseUserId: string) {
  const { index, itemsById } = await buildClosetIndex(supabaseUserId);
  if (index.length < MIN_WARDROBE_SIZE) {
    throw new HttpError(
      422,
      'INSUFFICIENT_ITEMS',
      `Add at least ${MIN_WARDROBE_SIZE} closet items before generating full outfits.`,
    );
  }
  return { itemsById };
}

async function buildVarietyContext(
  supabaseUserId: string,
  itemsById: Map<string, BuilderItem>,
): Promise<ClosetOutfitVarietyContext> {
  const [recentIds, preference] = await Promise.all([
    closetRepository.getRecentlyUsedItemIds(supabaseUserId, RECENT_OUTFITS_FOR_VARIETY),
    closetRepository.getPreferenceItemIds(supabaseUserId),
  ]);

  const toNamed = (ids: string[]) =>
    ids
      .map((id) => itemsById.get(id))
      .filter((item): item is BuilderItem => Boolean(item))
      .map((item) => ({ id: item.id, name: item.title }));

  return {
    recentlyUsedItems: toNamed(recentIds),
    preference: { loved: toNamed(preference.loved), hated: toNamed(preference.hated) },
  };
}

function toIndexItem(item: BuilderItem): ClosetOutfitIndexItem {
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

async function generateOutfitSketch(
  jobId: string,
  outfit: { title: string; items: MappedClosetItem[] },
  subjectBrief: string,
  supabaseUserId: string,
  headshotImageUrl?: string | null,
) {
  try {
    const hasIdentityReference = Boolean(headshotImageUrl && headshotImageUrl.startsWith('https://'));

    const prompt = buildClosetOutfitSketchPrompt({
      outfitTitle: outfit.title,
      items: outfit.items,
      subjectBrief,
      hasIdentityReference,
    });

    const generatedImage = await openAiClient.generateImage({
      prompt,
      model: env.OPENAI_OUTFIT_SKETCH_MODEL,
      size: '1024x1536',
      quality: env.OPENAI_OUTFIT_SKETCH_QUALITY,
      outputFormat: 'jpeg',
      supabaseUserId,
      feature: 'outfit-sketch',
      styleRefImageUrls: hasIdentityReference ? [headshotImageUrl!] : undefined,
      logContext: { jobId, outfitTitle: outfit.title },
    });

    const storedFile = await storageProvider.storeGeneratedFile({
      category: 'closet-sketch',
      fileExtension: '.jpg',
      mimeType: generatedImage.mimeType,
      data: generatedImage.data,
    });

    await closetRepository.updateSketchJob(jobId, {
      status: 'ready',
      sketchImageUrl: `${env.STORAGE_PUBLIC_BASE_URL}/media/${storedFile.storageKey}`,
      sketchStorageKey: storedFile.storageKey,
      sketchMimeType: generatedImage.mimeType,
      sketchImageData: generatedImage.data,
    });
  } catch (error) {
    const { code, message } = describeError(error);
    logger.error({ jobId, outfitTitle: outfit.title, errorCode: code, error }, 'Closet outfit sketch generation failed');
    await closetRepository.updateSketchJob(jobId, {
      status: 'failed',
      sketchImageUrl: null,
      sketchStorageKey: null,
      sketchMimeType: null,
      sketchImageData: null,
      sketchErrorCode: code,
      sketchErrorMessage: message,
    });
  }
}

async function attachFeedbackIds(
  outfits: Omit<ResolvedOutfit, 'feedbackId' | 'feedback' | 'sketchJobId' | 'sketchStatus' | 'sketchImageUrl'>[],
  formality: string,
  supabaseUserId: string,
): Promise<Omit<ResolvedOutfit, 'sketchJobId' | 'sketchStatus' | 'sketchImageUrl'>[]> {
  const rows = await closetRepository.createOutfitFeedbackRows(
    supabaseUserId,
    formality,
    outfits.map((outfit) => ({ title: outfit.title, itemIds: outfit.items.map((item) => item.id) })),
  );
  return outfits.map((outfit, index) => ({ ...outfit, feedbackId: rows[index]!.id, feedback: null }));
}

async function attachSketchJobs(
  outfits: Omit<ResolvedOutfit, 'sketchJobId' | 'sketchStatus' | 'sketchImageUrl'>[],
  supabaseUserId: string,
): Promise<ResolvedOutfit[]> {
  const profile = await profileRepository.findByUserId(supabaseUserId);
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

  const jobs = await Promise.all(outfits.map(() => closetRepository.createSketchJob()));

  const withJobs: ResolvedOutfit[] = outfits.map((outfit, index) => ({
    ...outfit,
    sketchJobId: jobs[index]!.id,
    sketchStatus: 'pending',
    sketchImageUrl: null,
  }));

  // Fire-and-forget, bounded-concurrency — the response returns immediately
  // with 'pending' sketch jobs; the client polls each via the existing
  // closet sketch-job endpoint. .catch() is a backstop against generateOutfitSketch's
  // own failure-path DB write itself throwing, which would otherwise escape
  // as an unhandled promise rejection.
  const generateOne = (outfit: ResolvedOutfit) =>
    generateOutfitSketch(outfit.sketchJobId, outfit, subjectBrief, supabaseUserId, headshotImageUrl);

  // Time-to-first-usable-outfit is the priority (The Wardrobe Edit, Part
  // II): the first outfit's image gets a dedicated lane instead of sharing
  // a concurrency-limited pool with two others from the very first tick.
  // Total concurrent generations across both lanes still never exceeds
  // SKETCH_GENERATION_CONCURRENCY — this reshapes who gets priority, it
  // does not raise the actual concurrency/cost/rate-limit envelope.
  const [first, ...rest] = withJobs;
  if (first) {
    generateOne(first).catch((error) => {
      logger.error({ supabaseUserId, error, outfitId: first.id }, 'Closet outfit sketch generation failed (first outfit)');
    });
  }
  if (rest.length) {
    runWithConcurrencyLimit(rest, Math.max(1, SKETCH_GENERATION_CONCURRENCY - 1), generateOne).catch((error) => {
      logger.error({ supabaseUserId, error }, 'Closet outfit sketch batch generation failed');
    });
  }

  return withJobs;
}

export const closetOutfitsService = {
  async generateOutfits(payload: GenerateClosetOutfitsPayload, supabaseUserId: string) {
    // Correlation id for the structured diagnostics below (WP1) — one per
    // generation request, so a failure can be traced without logging any
    // wardrobe/profile content.
    const correlationId = randomUUID();
    const { itemsById } = await loadIndex(supabaseUserId);
    const closetItems = [...itemsById.values()];

    const [variety, seasonalTrends] = await Promise.all([
      buildVarietyContext(supabaseUserId, itemsById),
      loadSeasonalTrends(supabaseUserId, payload.hemisphere),
    ]);

    const temperatureC = payload.weatherContext?.apparentTemperatureC ?? payload.weatherContext?.temperatureC ?? null;
    const targetFormalityRank = TIER_FORMALITY_TARGET[payload.formality] ?? FORMALITY_RANK['Refined Casual'];
    const tier = tierForFormalityRank(targetFormalityRank);
    const { includeThermalLayer, includeOuterwear } = weatherGates(temperatureC, tier);

    const shortlists = buildOutfitSlotShortlists({
      closetItems,
      targetFormalityRank,
      tier,
      includeThermalLayer,
      includeOuterwear,
    });
    const accessoryShortlist = buildAccessoryShortlist(closetItems, targetFormalityRank);

    const slots = Object.keys(shortlists).filter((slot) => (shortlists[slot as keyof typeof shortlists]?.length ?? 0) > 0);
    if (!slots.includes('footwear') || !slots.includes('bottoms') || !slots.includes('primaryTop')) {
      throw new HttpError(
        422,
        'CLOSET_OUTFITS_INVALID',
        'Your closet needs footwear, bottoms, and a top to build a complete outfit.',
      );
    }

    const requiredSlots = requiredSlotsForTier(tier).filter((slot) => slots.includes(slot));
    const optionalSlots = new Set(slots.filter((slot) => !requiredSlots.includes(slot as OutfitSlot)));

    const shortlistsForPrompt: ClosetOutfitSlotShortlists = {};
    const idsBySlot: Record<string, string[]> = {};
    for (const slot of slots) {
      const items = shortlists[slot as keyof typeof shortlists]!;
      shortlistsForPrompt[slot] = items.map(toIndexItem);
      idsBySlot[slot] = items.map((item) => item.id);
    }

    const count = payload.count ?? TARGET_OUTFIT_COUNT;

    const userPrompt = buildClosetOutfitsChoiceUserPrompt({
      shortlists: shortlistsForPrompt,
      optionalSlots,
      accessoryShortlist: accessoryShortlist.map(toIndexItem),
      formality: payload.formality,
      weatherSummary: payload.weatherContext?.summary,
      weatherStylingHint: payload.weatherContext?.stylingHint,
      season: payload.weatherContext?.season,
      temperatureC,
      weatherCode: payload.weatherContext?.weatherCode,
      trendiness: payload.trendiness,
      additionalDetails: payload.additionalDetails,
      variety,
      seasonalTrends,
      count,
    });

    const aiResult = await openAiClient.createStructuredResponse({
      // WP1: per-request enum-constrained zod schema (mirrors the JSON schema
      // exactly) so an invalid model response fails fast at parse time with
      // OPENAI_SCHEMA_MISMATCH instead of silently resolving to zero outfits.
      schema: buildClosetOutfitsChoiceResponseSchema({
        slots,
        requiredSlots,
        idsBySlot,
        accessoryIds: accessoryShortlist.map((item) => item.id),
        includePrimaryVibe: true,
      }),
      jsonSchema: buildClosetOutfitsChoiceJsonSchema({
        slots,
        requiredSlots,
        idsBySlot,
        accessoryIds: accessoryShortlist.map((item) => item.id),
        count,
      }),
      instructions: buildClosetOutfitsChoiceSystemPrompt(count),
      userContent: [{ type: 'input_text' as const, text: userPrompt }],
      supabaseUserId,
      feature: 'outfit-generation',
    });

    const resolved = resolveChoiceOutfits({
      outfits: aiResult.outfits,
      idsBySlot,
      validAccessoryIds: new Set(accessoryShortlist.map((item) => item.id)),
      fixedItemIds: [],
      itemsById,
      idPrefix: 'outfit',
      tier,
      mapItem: mapClosetItem,
    });

    // WP1 recovery order (mirrors the on-device service): resolve and
    // validate each outfit independently and deliver the valid ones
    // immediately — if 3 of 5 resolve, the caller gets 3, not an error for
    // missing the count. No second paid request is made to reach the
    // requested count, and no deterministic outfit is fabricated to mask a
    // failure (no composition-quality validator exists behind such a
    // fallback — the option is deferred, and a zero-valid batch fails
    // honestly instead). Structured diagnostics only — never raw model
    // output or item ids in ordinary production logs.
    const diagnosis = diagnoseChoiceOutfits({
      outfits: aiResult.outfits,
      idsBySlot,
      validAccessoryIds: new Set(accessoryShortlist.map((item) => item.id)),
      fixedItemIds: [],
      itemsById,
      tier,
    });
    const normalizedCount = diagnosis.filter((d) => d.outcome === 'normalized').length;
    if (resolved.length === 0) {
      logger.error(
        {
          correlationId,
          formality: payload.formality,
          requestedCount: count,
          parsedCount: aiResult.outfits.length,
          resolvedCount: 0,
          outfits: diagnosis,
        },
        'Closet outfit generation resolved zero outfits',
      );
      throw new HttpError(502, 'CLOSET_OUTFITS_INVALID', "Couldn't assemble an outfit from your closet. Try a different formality, or add more tops, bottoms, or layers.");
    }
    if (resolved.length < aiResult.outfits.length || normalizedCount > 0) {
      logger.warn(
        {
          correlationId,
          formality: payload.formality,
          requestedCount: count,
          parsedCount: aiResult.outfits.length,
          resolvedCount: resolved.length,
          normalizedCount,
          outfits: diagnosis.filter((d) => d.outcome !== 'accepted'),
        },
        'Closet outfit generation partially resolved',
      );
    }
    ensureFootwearPresent(resolved, closetItems, tier, targetFormalityRank, mapClosetItem);

    const withFeedbackIds = await attachFeedbackIds(resolved, payload.formality, supabaseUserId);
    const withSketchJobs = await attachSketchJobs(withFeedbackIds, supabaseUserId);

    // All 5 outfits share the same requested formality/weather/context, so
    // at varietyLevel 0 they legitimately (and deterministically) resolve to
    // the same single best-fit fragrance — not a bug, an accurate reflection
    // of one shared context (spec section 32's "do not force artificial
    // diversity" principle, applied here too). Above 0 though, each outfit
    // must get its OWN independent weighted-random draw from the qualifying
    // pool — scoring once and copying the result onto all 5 cards (the
    // previous implementation) made the variety slider a no-op for this
    // flow specifically, since one shared draw is one shared draw no matter
    // how wide the qualifying pool is. loadOwnedFragrances still runs once
    // (spec section 36 — one query per request); only the scoring/selection
    // itself repeats per outfit.
    const loadedFragrances = await loadOwnedFragrances(supabaseUserId);

    return {
      outfits: withSketchJobs.map((outfit) => ({
        ...outfit,
        fragranceRecommendations: scoreLoadedFragrances(loadedFragrances, {
          season: payload.weatherContext?.season,
          temperatureC: temperatureC ?? undefined,
          formalityTier: payload.formality,
          outfitVibe: outfit.primaryVibe,
          varietyLevel: payload.fragranceVariety,
        }),
      })),
    };
  },

  async generateOutfitVariations(payload: GenerateClosetOutfitVariationsPayload, supabaseUserId: string) {
    const { itemsById } = await loadIndex(supabaseUserId);
    const closetItems = [...itemsById.values()];
    const seasonalTrends = await loadSeasonalTrends(supabaseUserId, payload.hemisphere);

    const validBaseIds = payload.baseItemIds.filter((id) => itemsById.has(id));
    if (validBaseIds.length < 2) {
      throw new HttpError(422, 'INVALID_BASE_OUTFIT', 'The selected outfit no longer matches your closet.');
    }

    const swapItemIds = payload.swapItemIds.filter((id) => validBaseIds.includes(id));
    if (swapItemIds.length === 0) {
      throw new HttpError(422, 'INVALID_SWAP_ITEMS', 'Select 1 or 2 items from the outfit to swap.');
    }
    const keepItemIds = validBaseIds.filter((id) => !swapItemIds.includes(id));

    const temperatureC = payload.weatherContext?.apparentTemperatureC ?? payload.weatherContext?.temperatureC ?? null;
    const targetFormalityRank = TIER_FORMALITY_TARGET[payload.formality] ?? FORMALITY_RANK['Refined Casual'];

    // Each swap slot is constrained to the SAME garment group as the item
    // being replaced — a shoe swap only ever offers other shoes. The
    // shortlist is generous (not just a handful) so the model can reason
    // about which real replacement actually coordinates with the kept pieces.
    const excludeIds = new Set(validBaseIds);
    const slots: string[] = [];
    const idsBySlot: Record<string, string[]> = {};
    const swapShortlists: ClosetOutfitSlotShortlists = {};

    for (const swapId of swapItemIds) {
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
      throw new HttpError(
        502,
        'CLOSET_OUTFITS_INVALID',
        'Your closet does not have another item in the same category to swap in.',
      );
    }

    const keepItems = keepItemIds.map((id) => toIndexItem(itemsById.get(id)!));

    const userPrompt = buildClosetOutfitVariationsChoiceUserPrompt({
      keepItems,
      swapShortlists,
      formality: payload.formality,
      weatherSummary: payload.weatherContext?.summary,
      weatherStylingHint: payload.weatherContext?.stylingHint,
      season: payload.weatherContext?.season,
      temperatureC,
      weatherCode: payload.weatherContext?.weatherCode,
      trendiness: payload.trendiness,
      additionalDetails: payload.additionalDetails,
      seasonalTrends,
    });

    const aiResult = await openAiClient.createStructuredResponse({
      // WP1: per-request schema mirroring the variations JSON schema — the
      // static schema wrongly required primaryVibe, which the variations
      // JSON schema forbids, so a valid variations response could never
      // parse. includePrimaryVibe: false fixes that latent mismatch.
      schema: buildClosetOutfitsChoiceResponseSchema({
        slots,
        requiredSlots: slots,
        idsBySlot,
        accessoryIds: [],
        includePrimaryVibe: false,
      }),
      jsonSchema: buildClosetOutfitVariationsChoiceJsonSchema({
        slots,
        requiredSlots: slots,
        idsBySlot,
        accessoryIds: [],
        maxCount: TARGET_OUTFIT_COUNT,
      }),
      instructions: buildClosetOutfitsChoiceSystemPrompt(),
      userContent: [{ type: 'input_text' as const, text: userPrompt }],
      supabaseUserId,
      feature: 'outfit-generation',
    });

    const resolved = resolveChoiceOutfits({
      outfits: aiResult.outfits,
      idsBySlot,
      validAccessoryIds: new Set(),
      fixedItemIds: keepItemIds,
      itemsById,
      idPrefix: 'outfit-variant',
      tier: tierForFormalityRank(targetFormalityRank),
      mapItem: mapClosetItem,
    });

    if (resolved.length === 0) {
      throw new HttpError(502, 'CLOSET_OUTFITS_INVALID', 'Could not generate variations for that outfit. Please try again.');
    }

    const withFeedbackIds = await attachFeedbackIds(resolved, payload.formality, supabaseUserId);
    return { outfits: await attachSketchJobs(withFeedbackIds, supabaseUserId) };
  },

  // Partial update: adds/removes just the hat/bag slot from an already-shown
  // outfit, keeping every other item, the title, and the rationale exactly as
  // they were — only the item list and sketch change.
  async updateOutfitAccessories(payload: UpdateClosetOutfitAccessoriesPayload, supabaseUserId: string) {
    const { itemsById } = await loadIndex(supabaseUserId);
    const closetItems = [...itemsById.values()];

    const validItemIds = payload.itemIds.filter((id) => itemsById.has(id));
    if (validItemIds.length < 2) {
      throw new HttpError(422, 'INVALID_BASE_OUTFIT', 'This outfit no longer matches your closet.');
    }

    const targetFormalityRank = TIER_FORMALITY_TARGET[payload.formality] ?? FORMALITY_RANK['Refined Casual'];
    const tier = tierForFormalityRank(targetFormalityRank);

    const itemIds = applyHatBagToggles({
      itemIds: validItemIds,
      itemsById,
      closetItems,
      tier,
      targetFormalityRank,
      includeHat: payload.includeHat,
      includeBag: payload.includeBag,
    });

    const items = itemIds.map((id) => mapClosetItem(itemsById.get(id)!));
    const [feedbackRow] = await closetRepository.createOutfitFeedbackRows(supabaseUserId, payload.formality, [
      { title: payload.title, itemIds },
    ]);

    const { bySlot: framedBySlot, accessoryItems: framedAccessoryItems } = classifyItemsBySlot(itemIds, itemsById);

    const outfit = {
      id: `outfit-${itemIds.join('-')}`,
      title: payload.title,
      whyItWorks: payload.whyItWorks,
      items,
      framework: buildFrameworkBreakdown({ tier, bySlot: framedBySlot, accessoryItems: framedAccessoryItems }),
      feedbackId: feedbackRow!.id,
      feedback: null as 'love' | 'hate' | null,
    };

    const [withSketch] = await attachSketchJobs([outfit], supabaseUserId);
    return { outfit: withSketch! };
  },

  async setOutfitFeedback(feedbackId: string, supabaseUserId: string, feedback: 'love' | 'hate' | null) {
    const updated = await closetRepository.setOutfitFeedback(feedbackId, supabaseUserId, feedback);
    if (!updated) {
      throw new HttpError(404, 'OUTFIT_FEEDBACK_NOT_FOUND', 'No generated outfit exists for the provided id.');
    }
    return { feedbackId, feedback };
  },
};
