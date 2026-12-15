// On-device port of backend/src/modules/closet/closet-outfits.service.ts's
// generateOutfits/generateOutfitVariations/updateOutfitAccessories, as part
// of the local-first migration's closet outfit-generation cutover. Reuses
// domain/closet/closet-outfit-builder.ts (shortlists, hat/bag toggles,
// framework display), domain/closet/closet-outfit-resolution.ts (choice
// resolution, footwear guarantee), domain/closet/closet-outfit-schemas.ts
// (response schema + dynamic JSON schema builders), and
// domain/ai-prompts/closet-outfits.prompts.ts (system/user prompts) --
// all already shared with the backend, see each file's own header comment.
//
// Two backend integrations are deliberately NOT wired here yet, since
// neither has an on-device data source to draw from:
//   - Seasonal fashion trends (always passed as `null` -- the prompt
//     builder already handles this gracefully, same as a backend account
//     with no trend profile generated yet).
//   - Fragrance recommendations (always omitted -- the field is optional
//     on ClosetGeneratedOutfit; wire in once fragrances has its own
//     local-first port).
// Both are real, intentional scope boundaries, not oversights -- see the
// local-first migration's Closet-domain research notes.
//
// Outfit sketches are generated with the SAME bounded concurrency
// (runWithConcurrencyLimit) the backend uses, limit 3 -- not to protect
// shared server memory (the backend's original reason, which doesn't
// apply on-device), but because the single OpenAI API key behind this
// device has its own per-account image-generation rate limit: running all
// 5 sketches fully unbounded (plain Promise.all) burst all 5 image
// requests at once and started tripping 429s that the retry handler
// couldn't fully absorb, visibly surfacing as "Sketch unavailable" on one
// or more outfits. A sequential for-loop (an earlier version of this
// file) avoided that but made the loading spinner sit for ~5x a single
// sketch's generation time. limit=3 is a middle ground: enough overlap to
// meaningfully cut wall time, low enough to stay under the rate limit in
// practice. Each attachSketch call is still independently try/caught, so
// a sketch that does fail only degrades that one outfit to sketchStatus
// 'failed' rather than aborting the batch.

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { randomUuid } from '@/lib/uuid';
import { runWithConcurrencyLimit } from '@/domain/shared/concurrency-limit';
import { imageUriFor } from '@/lib/images/local-image-store';
import {
  buildOutfitSlotShortlists,
  buildAccessoryShortlist,
  buildVariantCandidates,
  applyHatBagToggles,
  classifyItemsBySlot,
  buildFrameworkBreakdown,
} from '@/domain/closet/closet-outfit-builder';
import {
  FORMALITY_RANK,
  GROUP_TO_SLOTS,
  requiredSlotsForTier,
  resolveGarmentGroup,
  TIER_FORMALITY_TARGET,
  tierForFormalityRank,
  weatherGates,
  type OutfitSlot,
  type TierSlug,
} from '@/domain/closet/closet-taxonomy';
import { amendWhyItWorksForItemChange, resolveChoiceOutfits, ensureFootwearPresent, diagnoseChoiceOutfits } from '@/domain/closet/closet-outfit-resolution';
import { toIndexItem } from '@/domain/trips/trips-closet-only';
import { buildClosetOutfitsChoiceResponseSchema, buildClosetOutfitsChoiceJsonSchema, buildClosetOutfitVariationsChoiceJsonSchema } from '@/domain/closet/closet-outfit-schemas';
import {
  buildClosetOutfitsChoiceSystemPrompt,
  buildClosetOutfitsChoiceUserPrompt,
  buildClosetOutfitVariationsChoiceUserPrompt,
  type ClosetOutfitSlotShortlists,
} from '@/domain/ai-prompts/closet-outfits.prompts';
import { generateClosetOutfitSketchLocally } from './closet-outfit-sketch-service';
import { registerPendingSketchJob, resolveSketchJob, cancelSketchJob } from './closet-sketch-job-registry';
import { record as recordTiming, persistTimings as persistGenerationTimings } from '@/lib/generation-timing';
import { toFrontendClosetItem } from '@/lib/db/mappers/closet-item-mapper';
import { getClosetItems } from '@/lib/db/repositories/closet-items.repository';
import type { AnyVestureDb, ClosetItemRow } from '@/lib/db/repositories/closet-items.repository';
import { formatTierLabel } from '@/lib/outfit-utils';
import {
  scopeClosetItemsToWardrobe,
  CollectionCannotSupportError,
  tierCannotSupportDetail,
  humanJoinMissing,
} from '@/lib/wardrobes/wardrobe-scope';
import { scopeGenerationItemsToAvailability } from '@/lib/availability/generation-availability-scope';
import { InsufficientAvailableInventoryError } from '@/domain/closet/garment-availability';
import { getLocalDayKey } from '@/lib/week-days';
import { loadAppSettings } from '@/lib/app-settings-storage';
import type { CarePreferenceOverrides } from '@/domain/closet/garment-care-defaults';
import { createOutfitFeedbackRows, getRecentlyUsedItemIds, getPreferenceItemIds } from '@/lib/db/repositories/closet-outfit-feedback.repository';
import type {
  ClosetGeneratedOutfit,
  GenerateClosetOutfitsRequest,
  GenerateClosetOutfitVariationsRequest,
  UpdateClosetOutfitAccessoriesRequest,
} from '@/types/api';

const MIN_WARDROBE_SIZE = 10;
const TARGET_OUTFIT_COUNT = 5;
const RECENT_OUTFITS_FOR_VARIETY = 10;
const SKETCH_CONCURRENCY_LIMIT = 3;

async function loadVarietyContext(itemsById: Map<string, ClosetItemRow>, database: AnyVestureDb) {
  const [recentIds, preference] = await Promise.all([
    getRecentlyUsedItemIds(RECENT_OUTFITS_FOR_VARIETY, database),
    getPreferenceItemIds(database),
  ]);
  const toNamed = (ids: string[]) =>
    ids
      .map((id) => itemsById.get(id))
      .filter((item): item is ClosetItemRow => Boolean(item))
      .map((item) => ({ id: item.id, name: item.title }));
  return {
    recentlyUsedItems: toNamed(recentIds),
    preference: { loved: toNamed(preference.loved), hated: toNamed(preference.hated) },
  };
}

/** Generates a resolved outfit's sketch, converting any failure into sketchStatus 'failed' rather than aborting the whole batch -- same resilience the backend's own try/catch around generateOutfitSketch provides. `sketchJobId` is the pre-minted job the caller registered pending (progressive callers); without it a fresh id is minted for the synchronous single-sketch path. */
async function attachSketch(
  outfit: { id: string; title: string; whyItWorks: string; items: ReturnType<typeof toFrontendClosetItem>[]; framework: ClosetGeneratedOutfit['framework']; feedbackId: string },
  onUsage?: OnUsage,
  sketchJobId: string = randomUuid(),
): Promise<ClosetGeneratedOutfit> {
  try {
    const sketch = await generateClosetOutfitSketchLocally(outfit.id, { title: outfit.title, items: outfit.items }, onUsage);
    return {
      ...outfit,
      feedback: null,
      sketchJobId,
      sketchStatus: 'ready',
      sketchImageUrl: imageUriFor(sketch.imagePath),
    };
  } catch (error) {
    console.error('[closet-outfit] sketch generation failed', { outfitId: outfit.id, error });
    return { ...outfit, feedback: null, sketchJobId, sketchStatus: 'failed', sketchImageUrl: null };
  }
}

/**
 * Returns the batch immediately with every outfit sketchStatus 'pending',
 * then resolves each sketch asynchronously (fire-and-forget) into the
 * shared job registry — the frontend's existing poll-by-jobId loop
 * (closetService.getItemSketch) picks each one up as it completes, exactly
 * the same mechanism it already used for the backend fallback path. This
 * replaced attachSketchesBounded, which AWAITED every sketch before
 * returning at all — the real root cause of "wait a very long time before
 * ANY outfit appears" on this, the primary production path (The Wardrobe
 * Edit, Part II).
 *
 * The first outfit gets a dedicated generation lane instead of sharing a
 * concurrency-limited pool with the others from the first tick — same
 * time-to-first-usable-outfit priority as the backend's own
 * attachSketchJobs, and total concurrent generations still never exceeds
 * SKETCH_CONCURRENCY_LIMIT.
 *
 * GEN_CONSOLIDATION: `signal` is the caller's AbortController (threaded
 * from the hook through the service). When it fires, no new sketch job
 * starts, and a sketch that finishes after the abort is cancelled in the
 * registry rather than resolved — so a late result is never surfaced on a
 * cancelled batch. An already-submitted image call still completes (the
 * provider client takes no external signal), mirroring Style a piece's
 * tier-sketch cancellation.
 */
function attachSketchesProgressive(
  resolvedOutfits: Parameters<typeof attachSketch>[0][],
  onUsage?: OnUsage,
  timingRequestId?: string,
  signal?: AbortSignal,
): ClosetGeneratedOutfit[] {
  const pending = resolvedOutfits.map((outfit) => {
    const sketchJobId = randomUuid();
    registerPendingSketchJob(sketchJobId);
    return { outfit, sketchJobId };
  });

  // P1 decoupling instrumentation (latency report §4.1): per-illustration
  // initiation/completion, and generation-complete when the batch's last
  // outstanding sketch reaches a terminal state.
  const outstanding = new Set(pending.map((p) => p.sketchJobId));
  function noteSketchTerminal(sketchJobId: string) {
    outstanding.delete(sketchJobId);
    if (timingRequestId && outstanding.size === 0) {
      recordTiming('generation-complete', { requestId: timingRequestId, outcome: 'all-terminal' });
      void persistGenerationTimings(timingRequestId);
    }
  }

  async function generateOne({ outfit, sketchJobId }: (typeof pending)[number]) {
    if (signal?.aborted) {
      cancelSketchJob(sketchJobId);
      noteSketchTerminal(sketchJobId);
      return;
    }
    if (timingRequestId) recordTiming('illustration-initiated', { requestId: timingRequestId });
    const resolved = await attachSketch(outfit, onUsage, sketchJobId);
    if (signal?.aborted) {
      // The sketch finished after the user cancelled — do not apply it.
      cancelSketchJob(sketchJobId);
      if (timingRequestId) {
        recordTiming('illustration-complete', { requestId: timingRequestId, outcome: 'cancelled' });
      }
      noteSketchTerminal(sketchJobId);
      return;
    }
    resolveSketchJob(sketchJobId, { sketchStatus: resolved.sketchStatus, sketchImageUrl: resolved.sketchImageUrl });
    if (timingRequestId) {
      recordTiming('illustration-complete', { requestId: timingRequestId, outcome: resolved.sketchStatus });
    }
    noteSketchTerminal(sketchJobId);
  }

  const [first, ...rest] = pending;
  if (first) {
    generateOne(first).catch((error) => console.error('[closet-outfit] sketch generation failed (first outfit)', error));
  }
  if (rest.length) {
    runWithConcurrencyLimit(rest, Math.max(1, SKETCH_CONCURRENCY_LIMIT - 1), generateOne).catch((error) =>
      console.error('[closet-outfit] sketch batch generation failed', error),
    );
  }

  return pending.map(({ outfit, sketchJobId }) => ({
    ...outfit,
    feedback: null,
    sketchJobId,
    sketchStatus: 'pending' as const,
    sketchImageUrl: null,
  }));
}

export async function generateOutfitsLocally(
  request: GenerateClosetOutfitsRequest,
  database: AnyVestureDb,
  onUsage?: OnUsage,
  options?: { signal?: AbortSignal },
): Promise<{ outfits: ClosetGeneratedOutfit[] }> {
  // Correlation id for the structured diagnostics below — one per
  // generation request, so a failure can be traced without logging any
  // wardrobe/profile content (WP1: structured diagnostics only, never raw
  // model output or item ids in ordinary production logs).
  const correlationId = randomUuid();
  const loadedItems = await getClosetItems(database);
  // C04: collection scoping — filter the pool right after loading; every
  // downstream step (shortlists, the schema enum, resolveChoiceOutfits)
  // draws from the scoped pool only, so an outfit can never contain an
  // out-of-wardrobe garment. The size and required-slot checks below are
  // against the SCOPED pool and throw the collection-aware error before
  // any paid AI call — never silently widen to All my closet.
  const scope = await scopeClosetItemsToWardrobe(loadedItems, request.collectionId ?? null, database);
  const wardrobeScopedItems = scope.scopedItems;
  if (wardrobeScopedItems.length < MIN_WARDROBE_SIZE) {
    if (scope.collectionId) {
      throw new CollectionCannotSupportError(
        scope.collectionId,
        scope.wardrobeName!,
        `That wardrobe holds only ${wardrobeScopedItems.length} ${wardrobeScopedItems.length === 1 ? 'piece' : 'pieces'} — Build from closet needs at least ${MIN_WARDROBE_SIZE} pieces to work with.`,
      );
    }
    throw new Error(`Add at least ${MIN_WARDROBE_SIZE} closet items before generating full outfits.`);
  }

  // Project Rotation Package 6 (Workstream A, enforcement point 1):
  // availability-scope the pool AFTER wardrobe scoping (same C04 order
  // wardrobe-then-formality already uses), composed right at the source
  // so shortlists/accessoryShortlist/ensureFootwearPresent all draw from
  // the filtered pool only — no second, wider pool anywhere downstream.
  const asOfDateKey = getLocalDayKey(new Date());
  const carePreferences: CarePreferenceOverrides = { dressShirtMandatoryPressing: (await loadAppSettings()).dressShirtMandatoryPressing };
  const allItems = scopeGenerationItemsToAvailability(wardrobeScopedItems, asOfDateKey, asOfDateKey, carePreferences);
  if (allItems.length < MIN_WARDROBE_SIZE && wardrobeScopedItems.length >= MIN_WARDROBE_SIZE) {
    // The wardrobe itself is big enough — the shortfall is availability
    // (pieces at the cleaner, over their mandatory care threshold, or
    // manually marked unavailable), a different recovery story than
    // "add more pieces," so this gets its own error rather than being
    // reported as a wardrobe-capacity problem.
    throw new InsufficientAvailableInventoryError(
      `Only ${allItems.length} of your ${wardrobeScopedItems.length} ${wardrobeScopedItems.length === 1 ? 'piece is' : 'pieces are'} currently available — Build from closet needs at least ${MIN_WARDROBE_SIZE} available pieces to work with.`,
    );
  }
  const itemsById = new Map(allItems.map((item) => [item.id, item]));

  const variety = await loadVarietyContext(itemsById, database);
  const seasonalTrends = null; // see header comment

  const temperatureC = request.weatherContext?.apparentTemperatureC ?? request.weatherContext?.temperatureC ?? null;
  const targetFormalityRank = TIER_FORMALITY_TARGET[request.formality] ?? FORMALITY_RANK['Refined Casual'];
  const tier = tierForFormalityRank(targetFormalityRank);
  const { includeThermalLayer, includeOuterwear } = weatherGates(temperatureC, tier);

  const shortlists = buildOutfitSlotShortlists({
    closetItems: allItems,
    targetFormalityRank,
    tier,
    includeThermalLayer,
    includeOuterwear,
  });
  const accessoryShortlist = buildAccessoryShortlist(allItems, targetFormalityRank);

  const slots = Object.keys(shortlists).filter((slot) => (shortlists[slot as keyof typeof shortlists]?.length ?? 0) > 0);
  if (!slots.includes('footwear') || !slots.includes('bottoms') || !slots.includes('primaryTop')) {
    const missingSlots = (['footwear', 'bottoms', 'primaryTop'] as const).filter((slot) => !slots.includes(slot));
    const missing = missingSlots.map((slot) => (slot === 'footwear' ? 'shoes' : slot === 'bottoms' ? 'bottoms' : 'a top'));
    // Rare error-path-only check: would this SAME required slot also be
    // missing without availability filtering? If so it's a genuine
    // wardrobe-capacity problem (unchanged error below). If not, it's
    // specifically availability's doing — report that instead of telling
    // the user to add pieces they already own.
    const wardrobeOnlyShortlists = buildOutfitSlotShortlists({
      closetItems: wardrobeScopedItems,
      targetFormalityRank,
      tier,
      includeThermalLayer,
      includeOuterwear,
    });
    const wardrobeOnlySlots = Object.keys(wardrobeOnlyShortlists).filter(
      (slot) => (wardrobeOnlyShortlists[slot as keyof typeof wardrobeOnlyShortlists]?.length ?? 0) > 0,
    );
    const isAvailabilityCaused = missingSlots.every((slot) => wardrobeOnlySlots.includes(slot));
    if (isAvailabilityCaused) {
      throw new InsufficientAvailableInventoryError(
        `Too many of your pieces for ${humanJoinMissing(missing)} are currently unavailable to build a ${formatTierLabel(tier)} outfit.`,
      );
    }
    if (scope.collectionId) {
      throw new CollectionCannotSupportError(
        scope.collectionId,
        scope.wardrobeName!,
        tierCannotSupportDetail(formatTierLabel(tier), missing),
      );
    }
    throw new Error('Your closet needs footwear, bottoms, and a top to build a complete outfit.');
  }

  const requiredSlots = requiredSlotsForTier(tier).filter((slot) => slots.includes(slot));

  const shortlistsForPrompt: ClosetOutfitSlotShortlists = {};
  const idsBySlot: Record<string, string[]> = {};
  for (const slot of slots) {
    const items = shortlists[slot as keyof typeof shortlists]!;
    shortlistsForPrompt[slot] = items.map(toIndexItem);
    idsBySlot[slot] = items.map((item) => item.id);
  }

  const count = request.count ?? TARGET_OUTFIT_COUNT;

  const userPrompt = buildClosetOutfitsChoiceUserPrompt({
    shortlists: shortlistsForPrompt,
    optionalSlots: new Set(slots.filter((slot) => !requiredSlots.includes(slot as OutfitSlot))),
    accessoryShortlist: accessoryShortlist.map(toIndexItem),
    formality: request.formality,
    weatherSummary: request.weatherContext?.summary,
    weatherStylingHint: request.weatherContext?.stylingHint,
    season: request.weatherContext?.season,
    temperatureC,
    weatherCode: request.weatherContext?.weatherCode,
    trendiness: request.trendiness,
    additionalDetails: request.additionalDetails,
    variety,
    seasonalTrends,
    count,
  });

  const modelConfig = await resolveModelConfig();

  recordTiming('styling-initiated', { requestId: `closet-${correlationId}`, model: modelConfig.textModel });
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
    userContent: [{ type: 'input_text', text: userPrompt }],
    model: modelConfig.textModel,
    feature: 'outfit-generation',
    onUsage,
  });
  recordTiming('recommendation-available', { requestId: `closet-${correlationId}`, model: modelConfig.textModel });

  const resolutionStartedAt = Date.now();
  const resolved = resolveChoiceOutfits({
    outfits: aiResult.outfits,
    idsBySlot,
    validAccessoryIds: new Set(accessoryShortlist.map((item) => item.id)),
    fixedItemIds: [],
    itemsById,
    idPrefix: 'outfit',
    tier,
    mapItem: toFrontendClosetItem,
  });

  // WP1 recovery order: resolve and validate each outfit independently and
  // deliver the valid ones immediately — if 3 of 5 resolve, the user gets
  // 3, not an error for missing the count. No second paid request is made
  // to reach the requested count, and no deterministic outfit is fabricated
  // to mask a failure (a code-assembled outfit has no composition-quality
  // validator behind it, so it cannot be built to the required bar — the
  // local-fallback option is deferred, and a zero-valid batch fails
  // honestly instead).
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
    console.error('[closet-outfit] no outfits resolved', {
      correlationId,
      formality: request.formality,
      requestedCount: count,
      parsedCount: aiResult.outfits.length,
      resolvedCount: 0,
      outfits: diagnosis,
    });
    throw new Error("Couldn't assemble an outfit from your closet. Try a different formality, or add more tops, bottoms, or layers.");
  }
  if (resolved.length < aiResult.outfits.length || normalizedCount > 0) {
    console.warn('[closet-outfit] partial resolution', {
      correlationId,
      formality: request.formality,
      requestedCount: count,
      parsedCount: aiResult.outfits.length,
      resolvedCount: resolved.length,
      normalizedCount,
      outfits: diagnosis.filter((d) => d.outcome !== 'accepted'),
    });
  }
  ensureFootwearPresent(resolved, allItems, tier, targetFormalityRank, toFrontendClosetItem);
  recordTiming('wardrobe-resolution-complete', { requestId: `closet-${correlationId}`, durationMs: Date.now() - resolutionStartedAt });

  const feedbackRows = await createOutfitFeedbackRows(
    resolved.map((outfit) => ({ title: outfit.title, itemIds: outfit.items.map((item) => item.id) })),
    request.formality,
    database,
  );

  const outfits = attachSketchesProgressive(
    resolved.map((outfit, i) => ({ ...outfit, feedbackId: feedbackRows[i]!.id })),
    onUsage,
    `closet-${correlationId}`,
    options?.signal,
  );

  return { outfits };
}

export async function generateOutfitVariationsLocally(
  request: GenerateClosetOutfitVariationsRequest,
  database: AnyVestureDb,
  onUsage?: OnUsage,
  options?: { signal?: AbortSignal },
): Promise<{ outfits: ClosetGeneratedOutfit[] }> {
  const loadedItems = await getClosetItems(database);
  // C04: variations swap from the same wardrobe the outfit came from —
  // the pool is scoped before the swap candidates are built, so a
  // variation can never reintroduce an out-of-wardrobe garment. Kept
  // items are validated against the scoped pool below (validBaseIds);
  // a base item that left the wardrobe fails honestly instead of being
  // silently kept from outside it.
  const scope = await scopeClosetItemsToWardrobe(loadedItems, request.collectionId ?? null, database);
  const allItems = scope.scopedItems;
  if (allItems.length < MIN_WARDROBE_SIZE) {
    if (scope.collectionId) {
      throw new CollectionCannotSupportError(
        scope.collectionId,
        scope.wardrobeName!,
        `That wardrobe holds only ${allItems.length} ${allItems.length === 1 ? 'piece' : 'pieces'} — Build from closet needs at least ${MIN_WARDROBE_SIZE} pieces to work with.`,
      );
    }
    throw new Error(`Add at least ${MIN_WARDROBE_SIZE} closet items before generating full outfits.`);
  }
  const itemsById = new Map(allItems.map((item) => [item.id, item]));

  const validBaseIds = request.baseItemIds.filter((id) => itemsById.has(id));
  if (validBaseIds.length < 2) {
    throw new Error('The selected outfit no longer matches your closet.');
  }
  const swapItemIds = request.swapItemIds.filter((id) => validBaseIds.includes(id));
  if (swapItemIds.length === 0) {
    throw new Error('Select 1 or 2 items from the outfit to swap.');
  }
  const keepItemIds = validBaseIds.filter((id) => !swapItemIds.includes(id));

  const temperatureC = request.weatherContext?.apparentTemperatureC ?? request.weatherContext?.temperatureC ?? null;
  const targetFormalityRank = TIER_FORMALITY_TARGET[request.formality] ?? FORMALITY_RANK['Refined Casual'];

  // Project Rotation Package 6 (Workstream A, enforcement point 1):
  // availability-scope the SWAP CANDIDATE pool only — kept pieces
  // (keepItemIds) are the user's own already-chosen pieces, not a new
  // model pick, so their availability is a planned-outfit-conflict
  // concern (Week's own existing notice), never a reason to block or
  // silently reinterpret a variation request here.
  const asOfDateKey = getLocalDayKey(new Date());
  const carePreferences: CarePreferenceOverrides = { dressShirtMandatoryPressing: (await loadAppSettings()).dressShirtMandatoryPressing };
  const availableItems = scopeGenerationItemsToAvailability(allItems, asOfDateKey, asOfDateKey, carePreferences);
  const availableItemIds = new Set(availableItems.map((item) => item.id));

  const excludeIds = new Set(validBaseIds);
  const slots: string[] = [];
  const idsBySlot: Record<string, string[]> = {};
  const swapShortlists: ClosetOutfitSlotShortlists = {};

  for (const swapId of swapItemIds) {
    const originalItem = itemsById.get(swapId)!;
    const group = resolveGarmentGroup(originalItem);
    const slot = group ? GROUP_TO_SLOTS[group]?.[0] : undefined;
    if (!slot) continue;
    const candidates = buildVariantCandidates(originalItem, availableItems, targetFormalityRank, excludeIds);
    if (candidates.length === 0) continue;
    slots.push(slot);
    idsBySlot[slot] = candidates.map((item) => item.id);
    swapShortlists[slot] = candidates.map(toIndexItem);
  }

  if (slots.length === 0) {
    throw new Error('Your closet does not have another item in the same category to swap in.');
  }

  const keepItems = keepItemIds.map((id) => toIndexItem(itemsById.get(id)!));

  const userPrompt = buildClosetOutfitVariationsChoiceUserPrompt({
    keepItems,
    swapShortlists,
    formality: request.formality,
    weatherSummary: request.weatherContext?.summary,
    weatherStylingHint: request.weatherContext?.stylingHint,
    season: request.weatherContext?.season,
    temperatureC,
    weatherCode: request.weatherContext?.weatherCode,
    trendiness: request.trendiness,
    additionalDetails: request.additionalDetails,
    seasonalTrends: null,
  });

  const modelConfig = await resolveModelConfig();

  const variationsTimingId = `closet-variations-${randomUuid()}`;
  recordTiming('styling-initiated', { requestId: variationsTimingId, model: modelConfig.textModel });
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
    userContent: [{ type: 'input_text', text: userPrompt }],
    model: modelConfig.textModel,
    feature: 'outfit-generation',
    onUsage,
  });
  recordTiming('recommendation-available', { requestId: variationsTimingId, model: modelConfig.textModel });

  const resolutionStartedAt = Date.now();
  const resolvedBeforeAvailabilityBackstop = resolveChoiceOutfits({
    outfits: aiResult.outfits,
    idsBySlot,
    validAccessoryIds: new Set(),
    fixedItemIds: keepItemIds,
    itemsById,
    idPrefix: 'outfit-variant',
    tier: tierForFormalityRank(targetFormalityRank),
    mapItem: toFrontendClosetItem,
  });

  // Project Rotation Package 6 (Workstream A, enforcement point 3) —
  // defense-in-depth backstop, same insertion point B4/F7 already uses
  // (the full resolved composition, kept + new choice): idsBySlot was
  // already built from availableItems only, so this should essentially
  // never drop anything in practice; it exists to catch a required-slot
  // fallback ever force-filling from a wider, unscoped pool, the same
  // historical bug class wardrobe-scope.ts's own comments warn about.
  // Only the MODEL'S new choices are checked — never a kept piece
  // (keepItemIds), which was never drawn from this filtered pool and is
  // out of scope here (see the kept-piece comment above).
  const resolved = resolvedBeforeAvailabilityBackstop.filter((outfit) =>
    outfit.items.every((item) => keepItemIds.includes(item.id) || availableItemIds.has(item.id)),
  );

  if (resolved.length === 0) {
    throw new Error('Could not generate variations for that outfit. Please try again.');
  }
  recordTiming('wardrobe-resolution-complete', { requestId: variationsTimingId, durationMs: Date.now() - resolutionStartedAt });

  const feedbackRows = await createOutfitFeedbackRows(
    resolved.map((outfit) => ({ title: outfit.title, itemIds: outfit.items.map((item) => item.id) })),
    request.formality,
    database,
  );

  const outfits = attachSketchesProgressive(
    resolved.map((outfit, i) => ({ ...outfit, feedbackId: feedbackRows[i]!.id })),
    onUsage,
    variationsTimingId,
    options?.signal,
  );

  return { outfits };
}

export async function updateOutfitAccessoriesLocally(
  request: UpdateClosetOutfitAccessoriesRequest,
  database: AnyVestureDb,
  onUsage?: OnUsage,
): Promise<{ outfit: ClosetGeneratedOutfit }> {
  const allItems = await getClosetItems(database);
  const itemsById = new Map(allItems.map((item) => [item.id, item]));

  const validItemIds = request.itemIds.filter((id) => itemsById.has(id));
  if (validItemIds.length < 2) {
    throw new Error('This outfit no longer matches your closet.');
  }

  const targetFormalityRank = TIER_FORMALITY_TARGET[request.formality] ?? FORMALITY_RANK['Refined Casual'];
  const tier = tierForFormalityRank(targetFormalityRank);

  const itemIds = applyHatBagToggles({
    itemIds: validItemIds,
    itemsById,
    closetItems: allItems,
    tier,
    targetFormalityRank,
    includeHat: request.includeHat,
    includeBag: request.includeBag,
  });

  const items = itemIds.map((id) => toFrontendClosetItem(itemsById.get(id)!));
  // 03.6 #8: the AI wrote whyItWorks for the ORIGINAL item set; the
  // hat/bag toggles change it. Amend the commentary with a factual note
  // naming the change instead of reusing the stale text verbatim.
  const addedTitles = itemIds.filter((id) => !validItemIds.includes(id)).map((id) => itemsById.get(id)!.title);
  const removedTitles = validItemIds.filter((id) => !itemIds.includes(id)).map((id) => itemsById.get(id)!.title);
  const whyItWorks = amendWhyItWorksForItemChange(request.whyItWorks, { addedTitles, removedTitles });
  const [feedbackRow] = await createOutfitFeedbackRows([{ title: request.title, itemIds }], request.formality, database);

  const { bySlot: framedBySlot, accessoryItems: framedAccessoryItems } = classifyItemsBySlot(itemIds, itemsById);

  // P1 decoupling: a single-outfit accessory toggle returns pending
  // immediately and resolves its sketch into the shared registry (polled
  // via closetService.getItemSketch), like the batch paths — it no longer
  // blocks the caller on the whole image call.
  const sketchJobId = randomUuid();
  registerPendingSketchJob(sketchJobId);
  const outfitBase = {
    id: `outfit-${itemIds.join('-')}`,
    title: request.title,
    whyItWorks,
    items,
    framework: buildFrameworkBreakdown({ tier, bySlot: framedBySlot, accessoryItems: framedAccessoryItems }),
    feedbackId: feedbackRow!.id,
  };
  const outfit: ClosetGeneratedOutfit = {
    ...outfitBase,
    feedback: null,
    sketchJobId,
    sketchStatus: 'pending',
    sketchImageUrl: null,
  };

  attachSketch(outfitBase, onUsage, sketchJobId)
    .then((resolved) => {
      resolveSketchJob(sketchJobId, { sketchStatus: resolved.sketchStatus, sketchImageUrl: resolved.sketchImageUrl });
      recordTiming('illustration-complete', { requestId: `closet-accessories-${sketchJobId}`, outcome: resolved.sketchStatus });
    })
    .catch((error) => console.error('[closet-outfit] accessory sketch generation failed', error));
  recordTiming('illustration-initiated', { requestId: `closet-accessories-${sketchJobId}` });

  return { outfit };
}
