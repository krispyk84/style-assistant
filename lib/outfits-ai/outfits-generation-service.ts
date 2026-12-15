// On-device port of backend/src/modules/outfits/outfits.service.ts's
// generateOutfits/regenerateTier/pruneOutfitHistory, as part of the
// local-first migration's "Create a Look" cutover -- the app's core
// tiered outfit-generation flow. Reuses domain/ai-prompts/outfits.prompts.ts
// (system/user prompt builders, fully shared, zero changes needed),
// domain/outfits/outfits.schemas.ts (response schemas + dynamic JSON schema
// builders), domain/outfits/outfits-prompt-builders.ts (anchor
// normalization/dedup), and domain/outfits/closet-only-resolution.ts
// (closetOnly item-selection shortlists + id resolution, shared with the
// backend's own outfits.service.ts since Phase 1 of this migration).
//
// Two backend integrations are deliberately NOT wired here, for the same
// reason as every other domain this migration has already ported (closet
// outfit generation, favourites/week-plan): neither has an on-device data
// source to draw from.
//   - Style guide retrieval (RAG over an admin-uploaded style guide) --
//     always passed as undefined; every prompt builder already handles
//     this gracefully with its own fallback text.
//   - Seasonal fashion trends + fragrance recommendations -- always null/[]
//     for the same reason as the closet-outfit-generation port.
//
// Sketches are generated PROGRESSIVELY, not synchronously (Corrective
// Pass Phase 2, P1 decoupling — the closet path's proven pattern, see
// lib/closet-ai/closet-outfit-generation-service.ts's
// attachSketchesProgressive). generateOutfits/regenerateTier return as
// soon as the text recommendation is parsed, validated, resolved, and
// PERSISTED with sketchStatus 'pending' — each recommendation carries a
// sketchJobId registered in the shared sketch-job registry, and its
// illustration runs fire-and-forget through a bounded pool (first
// recommendation on a dedicated lane, the rest at limit 2 — total 3,
// SKETCH_CONCURRENCY_LIMIT). The existing frontend polling hooks
// (useResultsPolling.ts, via getOutfitResult re-reads and the new
// getOutfitSketch(jobId)) pick each sketch up as it completes, and a
// per-sketch row update (updateTierSketch) records the completion so a
// re-opened screen sees it. A mid-generation kill now loses at most the
// in-flight illustration — never the complete text recommendation.
//
// What the refactor moves is WHEN the illustration call happens, never
// WHAT it contains: every sketch still goes through
// checkVisualizationRequest + the same prompt builders, identity
// reference, wardrobe references, starting pieces, and composition rules
// (generateTierSketchLocally is unchanged). No quality/model downgrade,
// no extra styling request: slot text calls stay sequential (the
// previousVariations distinctness dependency is real), and the anchor
// description is cached per brief instead of re-described per slot.

import { openAiClient } from '@/lib/ai/openai-client';
import { classifyGenerationError } from '@/lib/generation-errors';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { randomUuid } from '@/lib/uuid';
import { runWithConcurrencyLimit } from '@/domain/shared/concurrency-limit';
import {
  registerPendingSketchJob,
  resolveSketchJob,
  getSketchJobState,
  setSketchJobState,
  cancelSketchJob,
} from '@/lib/closet-ai/closet-sketch-job-registry';
import { record as recordTiming, persistTimings as persistGenerationTimings } from '@/lib/generation-timing';
import { localImageToDataUrl } from '@/lib/closet-ai/closet-ai-service';
import { resolveHeadshotDataUrl } from '@/lib/images/headshot-data-url';
import { imageUriFor } from '@/lib/images/local-image-store';
import { getProfile } from '@/lib/db/repositories/profiles.repository';
import type { ProfileRow } from '@/lib/db/repositories/profiles.repository';
import { getClosetItems } from '@/lib/db/repositories/closet-items.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import { loadOwnedFragrancesLocally, scoreLoadedFragrancesLocally } from '@/lib/fragrances-ai/load-owned-fragrances';
import {
  upsertGeneratedOutfit,
  updateTierSketch,
  findGeneratedOutfit,
  findHistoryRequestIdsBeyondLimit,
  findProtectedRequestIds,
  deleteOutfitsByRequestIds,
  type LocalOutfitResponse,
  type LocalTierRecommendation,
  type LocalAnchorItem,
} from '@/lib/db/repositories/outfits.repository';
import {
  buildTierRoleShortlists,
  resolveClosetOnlyRecommendation,
  type TierRoleIdSets,
  type ClosetOnlyItem,
} from '@/domain/outfits/closet-only-resolution';
import { weatherGates } from '@/domain/closet/closet-taxonomy';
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
import type { ClosetOutfitSlotShortlists } from '@/domain/ai-prompts/closet-outfits.prompts';
import {
  buildGenerateOutfitsInstructions,
  buildGenerateOutfitsUserPrompt,
  buildRegenerateTierInstructions,
  buildRegenerateTierUserPrompt,
} from '@/domain/ai-prompts/outfits.prompts';
import { getNormalizedAnchorItems, getCanonicalAnchorDescription, deduplicateKeyPieces } from '@/domain/outfits/outfits-prompt-builders';
import {
  tieredOutfitGenerationSchema,
  buildTieredOutfitGenerationJsonSchema,
  singleTierRegenerationSchema,
  buildSingleTierRegenerationJsonSchema,
  closetOnlyTieredOutfitGenerationSchema,
  buildClosetOnlyTieredOutfitGenerationJsonSchema,
  closetOnlySingleTierRegenerationSchema,
  buildClosetOnlySingleTierRegenerationJsonSchema,
  type TieredOutfitGeneration,
} from '@/domain/outfits/outfits.schemas';
import { resolveAnchorDescriptionForSketchCached, baseRequestIdForAnchorCache, type AnchorDescriptionResult } from './anchor-description-service';
import { generateTierSketchLocally } from './tier-sketch-service';
import type { GenerateOutfitsRequest, OutfitTierSlug, StylistId } from '@/domain/contracts/outfits.contracts';
import type { OutfitPieceDto } from '@/domain/contracts/outfits.contracts';
import { resolveGarmentGroup } from '@/domain/closet/closet-taxonomy';
import { reconcileOutfitCompatibility, type CompatibilityPiece } from '@/domain/closet/outfit-compatibility';
import { amendWhyItWorksForItemChange } from '@/domain/closet/closet-outfit-resolution';

// F7: deterministic torso-layer compatibility (outfit-compatibility.ts) for
// the AI-anchor pipeline (Style a piece / Build around this / Ask a
// Stylist / tier regeneration) — the one generation surface with no
// structural slot concept at all (LookRecommendation/OutfitPiece never
// reference OutfitSlot). Real category metadata is only ever present when
// closetOnly resolved a piece against a real wardrobe item — this falls
// back to keyword text matching otherwise (outfit-compatibility.ts's own
// text-only path). The anchor is the user's explicit starting piece and is
// never the one dropped; only a keyPiece can be removed. Returns the
// (possibly trimmed) keyPieces plus any dropped titles for a whyItWorks
// amendment, mirroring closet-outfit-resolution.ts's own pattern.
function reconcileAnchorPieceCompatibility(
  anchorText: string,
  keyPieces: OutfitPieceDto[],
): { keyPieces: OutfitPieceDto[]; droppedTitles: string[] } {
  const pieces: CompatibilityPiece[] = [
    { id: 'anchor', text: anchorText, removable: false },
    ...keyPieces.map((piece, index) => ({
      id: `key-${index}`,
      text: piece.display_name,
      category: piece.metadata?.category
        ? resolveGarmentGroup({ category: piece.metadata.category, title: piece.display_name })
        : undefined,
      removable: true,
    })),
  ];
  const reconciled = reconcileOutfitCompatibility(pieces);
  if (reconciled.unresolved || reconciled.droppedIds.length === 0) {
    if (reconciled.unresolved) {
      console.warn('[outfits] torso-layer compatibility conflict could not be resolved for this tier');
    }
    return { keyPieces, droppedTitles: [] };
  }
  const droppedIndexes = new Set(reconciled.droppedIds.map((id) => Number(id.slice('key-'.length))));
  return {
    keyPieces: keyPieces.filter((_, index) => !droppedIndexes.has(index)),
    droppedTitles: reconciled.droppedTitles,
  };
}

const CANONICAL_TIERS: OutfitTierSlug[] = ['business', 'smart-casual', 'casual'];
export const HISTORY_RETENTION_LIMIT = 50;

/**
 * Bounded illustration concurrency, device-wide per batch — exactly the
 * closet path's proven SKETCH_CONCURRENCY_LIMIT = 3 (first recommendation
 * on a dedicated lane, the rest at limit − 1). The tiered path's calls are
 * heavier (sunburst/high + reference-image Responses path), so 3 is a
 * ceiling, not a floor — if the live-generation test shows 429s on this
 * path, drop it to 2 and record it; do not change the bound pre-emptively.
 */
export const TIER_SKETCH_CONCURRENCY_LIMIT = 3;

// LocalOutfitResponse's anchor path fields store the RELATIVE storage key
// (lib/images/local-image-store.ts's convention) -- imageUriFor resolves it
// to an absolute file:// URI before localImageToDataUrl's `new File(uri)`
// call, which requires one. Idempotent on an already-absolute URI, so this
// is also safe to call on a request's freshly-uploaded anchor image before
// it's ever been persisted.
function resolveAnchorImageDataUrl(imageUrl: string): string | null {
  if (imageUrl.startsWith('data:')) return imageUrl;
  return localImageToDataUrl(imageUriFor(imageUrl));
}

function profileToSubject(profile: ProfileRow | null) {
  return {
    gender: profile?.gender ?? null,
    bodyType: profile?.bodyType ?? null,
    fitTendency: profile?.fitTendency ?? null,
    heightCm: profile?.heightCm ?? null,
    weightKg: profile?.weightKg ?? null,
    weightDistribution: profile?.weightDistribution ?? null,
    skinTone: profile?.skinTone ?? null,
    hairColor: profile?.hairColor ?? null,
  };
}

// ── Progressive tier sketches (P1 decoupling) ───────────────────────────────
//
// The recommendation (text) and its illustration are independent axes:
//   recommendation per outfit — Queued → Generating → Validating → Ready | Failed
//   illustration per jobId    — Not started → Queued → Generating → Ready | Failed | Cancelled
// A failed illustration never invalidates its recommendation (the
// per-recommendation try/catch below preserves it); a failed
// recommendation never starts an illustration (jobs are only registered
// once the recommendation is built and persisted). Results are applied by
// (requestId, tier) — never by array index — and a sketch job's identity
// is its own randomUuid jobId, mapped 1:1 in the shared registry.

/** Everything one tier sketch needs that is identical across the batch: the cached anchor description, the subject brief, and the headshot. */
type TierSketchPreamble = {
  anchorDescription: string;
  anchorAntiDrift: string | null;
  colorMetadata: AnchorDescriptionResult['colorMetadata'];
  subjectBrief: string;
  headshotDataUrl: string | null;
};

/** Per-brief preamble promises, keyed by base requestId. The anchor vision call inside is itself cached per brief (anchor-description-service), so variant slots and tier regenerations share one description; the subject brief + headshot are local and cheap but resolved once for the same reason. Bounded — a requestId is unique per submit. */
const sketchPreamblePromises = new Map<string, Promise<TierSketchPreamble>>();
const MAX_CACHED_PREAMBLES = 20;

function getSketchPreamble(
  requestId: string,
  response: LocalOutfitResponse,
  profile: ProfileRow | null,
  onUsage?: OnUsage,
): Promise<TierSketchPreamble> {
  const cacheKey = baseRequestIdForAnchorCache(requestId);
  const cached = sketchPreamblePromises.get(cacheKey);
  if (cached) return cached;

  const promise = (async (): Promise<TierSketchPreamble> => {
    const { description: anchorItemDescription, antiDrift, colorMetadata } = await resolveAnchorDescriptionForSketchCached(
      cacheKey,
      response,
      resolveAnchorImageDataUrl,
      onUsage,
    );
    const headshotDataUrl = resolveHeadshotDataUrl(profile?.headshotImagePath);
    const { buildSubjectRenderingBrief } = await import('@/domain/closet/body-type-severity');
    const { block: subjectBrief } = buildSubjectRenderingBrief({
      ...profileToSubject(profile),
      hasIdentityReference: Boolean(headshotDataUrl),
    });
    return { anchorDescription: anchorItemDescription, anchorAntiDrift: antiDrift, colorMetadata, subjectBrief, headshotDataUrl };
  })();
  if (sketchPreamblePromises.size >= MAX_CACHED_PREAMBLES) {
    const oldest = sketchPreamblePromises.keys().next().value;
    if (oldest !== undefined) sketchPreamblePromises.delete(oldest);
  }
  sketchPreamblePromises.set(cacheKey, promise);
  promise.catch(() => {
    if (sketchPreamblePromises.get(cacheKey) === promise) sketchPreamblePromises.delete(cacheKey);
  });
  return promise;
}

type TierSketchJob = {
  jobId: string;
  requestId: string;
  recommendation: LocalTierRecommendation;
  preamble: Promise<TierSketchPreamble>;
  database: AnyVestureDb;
  onUsage?: OnUsage;
  /** Aborted by cancelOutfitSketches. The provider client takes no external signal, so an already-submitted image call cannot be un-submitted — the abort stops queued work from starting and stops a late result from being applied. */
  controller: AbortController;
};

/** Live sketch jobs by jobId, and the jobIds belonging to each requestId (for cancellation + terminal checks). */
const tierSketchJobs = new Map<string, TierSketchJob>();
const tierSketchJobIdsByRequest = new Map<string, Set<string>>();

function trackTierSketchJob(job: TierSketchJob): void {
  tierSketchJobs.set(job.jobId, job);
  let set = tierSketchJobIdsByRequest.get(job.requestId);
  if (!set) {
    set = new Set();
    tierSketchJobIdsByRequest.set(job.requestId, set);
  }
  set.add(job.jobId);
}

/** When the last outstanding sketch for a request reaches a terminal state, the timing record is complete — record it and persist it for export. */
function maybeFinishGenerationTiming(requestId: string): void {
  const jobIds = tierSketchJobIdsByRequest.get(requestId);
  if (!jobIds || jobIds.size === 0) return;
  for (const jobId of jobIds) {
    const state = getSketchJobState(jobId);
    if (state !== 'ready' && state !== 'failed' && state !== 'cancelled') return;
  }
  recordTiming('generation-complete', { requestId, outcome: 'all-terminal' });
  void persistGenerationTimings(requestId);
}

/** Runs one tier sketch job: Queued → Generating → Ready | Failed | Cancelled. Never throws — a failure degrades only this outfit's sketch. */
async function runTierSketchJob(job: TierSketchJob): Promise<void> {
  const { jobId, requestId, recommendation, database, onUsage, controller } = job;
  const { tier } = recommendation;
  try {
    if (controller.signal.aborted) {
      cancelSketchJob(jobId);
      maybeFinishGenerationTiming(requestId);
      return;
    }
    setSketchJobState(jobId, 'generating');
    recordTiming('illustration-initiated', { requestId, tier });
    const preamble = await job.preamble;
    if (controller.signal.aborted) {
      cancelSketchJob(jobId);
      maybeFinishGenerationTiming(requestId);
      return;
    }
    const sketch = await generateTierSketchLocally(
      requestId,
      preamble.anchorDescription,
      preamble.anchorAntiDrift,
      preamble.colorMetadata,
      preamble.subjectBrief,
      recommendation,
      onUsage,
      preamble.headshotDataUrl,
    );
    if (controller.signal.aborted) {
      // The image was already generated and saved by the leaf call, but
      // the user cancelled — do not attach it; the job stays Cancelled and
      // a retry can re-run it.
      cancelSketchJob(jobId);
      maybeFinishGenerationTiming(requestId);
      return;
    }
    recommendation.sketchStatus = 'ready';
    recommendation.sketchImagePath = sketch.imagePath;
    resolveSketchJob(jobId, { sketchStatus: 'ready', sketchImageUrl: imageUriFor(sketch.imagePath) });
    recordTiming('illustration-complete', { requestId, tier, outcome: 'ready' });
    await updateTierSketch(requestId, tier, { sketchStatus: 'ready', sketchImagePath: sketch.imagePath }, database).catch((error) =>
      console.error('[outfits] per-sketch persistence failed', { requestId, tier, error }),
    );
  } catch (error) {
    if (controller.signal.aborted) {
      cancelSketchJob(jobId);
      maybeFinishGenerationTiming(requestId);
      return;
    }
    console.error('[outfits] tier sketch generation failed', { requestId, tier, error });
    recommendation.sketchStatus = 'failed';
    recommendation.sketchImagePath = null;
    // WP5: store the classified message, not the raw error — the parser
    // embeds raw provider text ("(HTTP …: …)") in image-failure messages,
    // and this string renders verbatim as GeneratedSketchPanel's failedDetail.
    recommendation.sketchErrorMessage = classifyGenerationError(error).message;
    resolveSketchJob(jobId, {
      sketchStatus: 'failed',
      sketchImageUrl: null,
      sketchErrorMessage: recommendation.sketchErrorMessage,
    });
    recordTiming('illustration-complete', { requestId, tier, outcome: 'failed' });
    await updateTierSketch(
      requestId,
      tier,
      { sketchStatus: 'failed', sketchImagePath: null, sketchErrorMessage: recommendation.sketchErrorMessage },
      database,
    ).catch((persistenceError) => console.error('[outfits] per-sketch persistence failed', { requestId, tier, error: persistenceError }));
  } finally {
    maybeFinishGenerationTiming(requestId);
  }
}

/**
 * Fires a batch's tier sketches fire-and-forget through the shared
 * registry — the tiered equivalent of the closet path's
 * attachSketchesProgressive. The first recommendation gets a dedicated
 * generation lane; the rest share a pool at limit − 1, so total concurrent
 * generations never exceed TIER_SKETCH_CONCURRENCY_LIMIT (3). Every job
 * must already be registered pending with a sketchJobId on its
 * recommendation before this is called. Returns void — callers return
 * their persisted recommendations immediately.
 */
function attachTierSketchesProgressive(jobs: TierSketchJob[]): void {
  const [first, ...rest] = jobs;
  if (first) {
    runTierSketchJob(first).catch((error) => console.error('[outfits] sketch generation failed (first tier)', error));
  }
  if (rest.length > 0) {
    runWithConcurrencyLimit(rest, Math.max(1, TIER_SKETCH_CONCURRENCY_LIMIT - 1), runTierSketchJob).catch((error) =>
      console.error('[outfits] sketch batch generation failed', error),
    );
  }
}

/**
 * Aborts outstanding tier sketches for a request: queued work never
 * starts, late results are not applied, and the jobs are marked Cancelled
 * in the registry. Completed illustrations (and their recommendations)
 * persist untouched. Returns the jobIds actually cancelled.
 */
export function cancelOutfitSketches(requestId: string): string[] {
  const jobIds = tierSketchJobIdsByRequest.get(requestId);
  if (!jobIds) return [];
  const cancelled: string[] = [];
  for (const jobId of [...jobIds]) {
    const job = tierSketchJobs.get(jobId);
    if (!job) continue;
    const state = getSketchJobState(jobId);
    if (state === 'ready' || state === 'failed' || state === 'cancelled') continue;
    job.controller.abort();
    if (cancelSketchJob(jobId)) cancelled.push(jobId);
  }
  if (cancelled.length > 0) maybeFinishGenerationTiming(requestId);
  return cancelled;
}

/**
 * Re-runs ONLY the illustration for one failed (or cancelled) tier —
 * no new styling request, no new vision call: the anchor description,
 * subject brief, and headshot are reused from the per-brief preamble
 * cache (rebuilt from the persisted recommendation only if the cache
 * missed, e.g. after an app restart). Reuses the recommendation's
 * persisted sketchJobId so polling by jobId keeps working. Returns the
 * jobId with its (pending) status; the caller polls getOutfitSketch.
 * A sketch that is already ready, or already in flight, is not re-run.
 */
export async function retryOutfitSketch(
  requestId: string,
  tier: OutfitTierSlug,
  database: AnyVestureDb,
  onUsage?: OnUsage,
): Promise<{ jobId: string; sketchStatus: 'pending' | 'ready' | 'failed' }> {
  const existing = await findGeneratedOutfit(requestId, database);
  const recommendation = existing?.recommendations.find((item) => item.tier === tier);
  if (!existing || !recommendation) {
    throw new Error('No outfit request exists for the provided id.');
  }
  const jobId = recommendation.sketchJobId ?? randomUuid();
  const state = getSketchJobState(jobId);
  if (state === 'queued' || state === 'generating') {
    return { jobId, sketchStatus: 'pending' };
  }
  if (recommendation.sketchStatus === 'ready' && recommendation.sketchImagePath) {
    return { jobId, sketchStatus: 'ready' };
  }

  registerPendingSketchJob(jobId, { requestId, tier, variantIndex: recommendation.variantIndex });
  await updateTierSketch(requestId, tier, { sketchStatus: 'pending', sketchImagePath: null }, database).catch((error) =>
    console.error('[outfits] sketch retry persistence failed', { requestId, tier, error }),
  );
  const profile = await getProfile(database);
  const job: TierSketchJob = {
    jobId,
    requestId,
    recommendation,
    preamble: getSketchPreamble(requestId, existing, profile, onUsage),
    database,
    onUsage,
    controller: new AbortController(),
  };
  trackTierSketchJob(job);
  runTierSketchJob(job).catch((error) => console.error('[outfits] sketch retry failed', { requestId, tier, error }));
  return { jobId, sketchStatus: 'pending' };
}

/** True while a generateOutfits/regenerateTier call for this identity is still in flight (duplicate-submission guard). */
export function isOutfitGenerationInFlight(requestId: string): boolean {
  return inFlightGenerations.has(requestId);
}

// ── In-flight generation dedupe ─────────────────────────────────────────────
//
// A second generate/regenerate call for the same identity while one is in
// flight returns the SAME promise instead of starting a second paid
// styling request. Keyed by requestId for generateOutfits, and by
// `${requestId}:${tier}` for regenerateTier.

const inFlightGenerations = new Map<string, Promise<LocalOutfitResponse>>();

function dedupeInFlight<T extends LocalOutfitResponse>(key: string, start: () => Promise<T>): Promise<T> {
  const existing = inFlightGenerations.get(key);
  if (existing) return existing as Promise<T>;
  const promise = start().finally(() => {
    if (inFlightGenerations.get(key) === promise) inFlightGenerations.delete(key);
  });
  inFlightGenerations.set(key, promise);
  return promise;
}

function toLocalAnchorItems(items: GenerateOutfitsRequest['anchorItems']): LocalAnchorItem[] | undefined {
  return items?.map((item) => ({ description: item.description, imagePath: item.imageUrl ?? null }));
}

/**
 * Generates the tiered recommendations for one request and returns as soon
 * as the recommendations are Ready — parsed, validated, resolved, and
 * PERSISTED with sketchStatus 'pending'. Illustrations run
 * fire-and-forget through attachTierSketchesProgressive and resolve into
 * the shared registry (poll via getOutfitSketch(jobId) / getOutfitResult).
 * A second concurrent call for the same requestId returns the in-flight
 * promise instead of starting a second paid styling request.
 */
export function generateOutfitsLocally(
  input: GenerateOutfitsRequest,
  database: AnyVestureDb,
  onUsage?: OnUsage,
  options?: { signal?: AbortSignal },
): Promise<LocalOutfitResponse> {
  return dedupeInFlight(input.requestId, async () => {
    try {
      return await generateOutfitsLocallyInner(input, database, onUsage, options);
    } catch (error) {
      recordTiming('generation-complete', { requestId: input.requestId, outcome: 'failed' });
      void persistGenerationTimings(input.requestId);
      throw error;
    }
  });
}

async function generateOutfitsLocallyInner(
  input: GenerateOutfitsRequest,
  database: AnyVestureDb,
  onUsage?: OnUsage,
  options?: { signal?: AbortSignal },
): Promise<LocalOutfitResponse> {
  const selectedTiers = CANONICAL_TIERS.filter((tier) => input.selectedTiers.includes(tier));
  const tiersToGenerate = input.generateOnlyTier ? selectedTiers.filter((t) => t === input.generateOnlyTier) : selectedTiers;
  const anchorItems = getNormalizedAnchorItems(input);
  const profile = await getProfile(database);
  const vibeKeywords = input.vibeKeywords?.trim() || null;
  const ownedFragrances = await loadOwnedFragrancesLocally(database);

  // C04: a collectionId implies closetOnly — a wardrobe request never
  // generates unconstrained, even from a stale route that forgot the flag.
  const closetConstrained = input.closetOnly || !!input.collectionId;
  const loadedClosetItems = closetConstrained ? await getClosetItems(database) : [];
  // C04: collection scoping — filter the pool right after loading, before
  // itemsById / shortlists / the schema enum / resolution. Everything
  // downstream draws from the scoped pool only; that is what closes the
  // resolveRole first-valid-ID hole (the fallback and the fill pool can
  // only ever substitute an in-collection item — there is no wider pool
  // downstream to fall back to).
  const scope = await scopeClosetItemsToWardrobe(loadedClosetItems, input.collectionId ?? null, database);
  const wardrobeScopedItems = scope.scopedItems;
  // Project Rotation Package 6 (Workstream A, enforcement point 1):
  // availability-scope AFTER wardrobe scoping, same C04 order. Everything
  // downstream (shortlists, idSets, resolveClosetOnlyRecommendation's
  // own fallback) draws from this filtered pool only — no second, wider
  // pool to fall back to, mirroring closet-outfit-generation-service.ts.
  const outfitsAsOfDateKey = getLocalDayKey(new Date());
  const outfitsCarePreferences: CarePreferenceOverrides = closetConstrained
    ? { dressShirtMandatoryPressing: (await loadAppSettings()).dressShirtMandatoryPressing }
    : {};
  const closetItems = closetConstrained
    ? scopeGenerationItemsToAvailability(wardrobeScopedItems, outfitsAsOfDateKey, outfitsAsOfDateKey, outfitsCarePreferences)
    : wardrobeScopedItems;
  const itemsById = new Map((closetItems as ClosetOnlyItem[]).map((item) => [item.id, item]));
  // C04: anchor exception — a closet anchor outside the wardrobe is
  // allowed as an explicit exception (the anchor never moves); complements
  // still come from inside the wardrobe only. The anchor's closet
  // identity is the candidate ids threaded through toInternalRequest,
  // verified against the FULL loaded closet here (the scoped pool alone
  // cannot tell an out-of-collection closet anchor from an external
  // photo/described anchor).
  const fullClosetIds = new Set(loadedClosetItems.map((item) => item.id));
  const anchorClosetIds = (input.anchorClosetItemIds ?? []).filter((id) => fullClosetIds.has(id));
  const anchorOutsideCollection =
    scope.collectionId !== null && anchorClosetIds.some((id) => !scope.memberIds!.has(id));
  const temperatureC = input.weatherContext?.apparentTemperatureC ?? input.weatherContext?.temperatureC ?? null;

  const shortlistsByTier: Record<string, ClosetOutfitSlotShortlists> = {};
  const idSetsByTier: Record<string, TierRoleIdSets> = {};
  if (closetConstrained) {
    for (const tier of tiersToGenerate) {
      const { includeThermalLayer, includeOuterwear } = weatherGates(temperatureC, tier);
      const { forPrompt, idSets } = buildTierRoleShortlists({
        closetItems: closetItems as ClosetOnlyItem[],
        tier,
        includeThermalLayer,
        includeOuterwear,
        includeHat: !!input.includeHat,
        includeBag: !!input.includeBag,
      });
      shortlistsByTier[tier] = forPrompt;
      idSetsByTier[tier] = idSets;
    }
    // C04: pre-generation check — before any paid AI call, a wardrobe
    // that cannot support a requested tier fails with the recovery
    // options (add pieces / change formality / use the entire closet)
    // instead of generating a degraded outfit or silently widening.
    if (scope.collectionId) {
      for (const tier of tiersToGenerate) {
        const idSets = idSetsByTier[tier]!;
        const missing: string[] = [];
        if (idSets.keyPieces.size === 0) missing.push('key pieces');
        if (idSets.shoes.size === 0) missing.push('shoes');
        if (missing.length > 0) {
          // Rare error-path-only check: would this SAME required role
          // also be empty without availability filtering? If so it's a
          // genuine wardrobe-capacity problem (unchanged error below).
          // If not, availability is specifically the cause.
          const { includeThermalLayer, includeOuterwear } = weatherGates(temperatureC, tier);
          const wardrobeOnly = buildTierRoleShortlists({
            closetItems: wardrobeScopedItems as ClosetOnlyItem[],
            tier,
            includeThermalLayer,
            includeOuterwear,
            includeHat: !!input.includeHat,
            includeBag: !!input.includeBag,
          });
          const isAvailabilityCaused =
            (idSets.keyPieces.size === 0 ? wardrobeOnly.idSets.keyPieces.size > 0 : true) &&
            (idSets.shoes.size === 0 ? wardrobeOnly.idSets.shoes.size > 0 : true);
          if (isAvailabilityCaused) {
            throw new InsufficientAvailableInventoryError(
              `Too many of your pieces for ${humanJoinMissing(missing)} are currently unavailable to build a ${formatTierLabel(tier)} outfit.`,
            );
          }
          throw new CollectionCannotSupportError(
            scope.collectionId,
            scope.wardrobeName!,
            tierCannotSupportDetail(formatTierLabel(tier), missing),
          );
        }
      }
    }
  }

  const userContent: Array<{ type: 'input_text'; text: string } | { type: 'input_image'; image_url: string; detail?: 'low' | 'high' | 'auto' }> = [
    {
      type: 'input_text',
      text: buildGenerateOutfitsUserPrompt(
        { ...input, anchorItems, selectedTiers: tiersToGenerate, anchorItemDescription: getCanonicalAnchorDescription(input) },
        profile,
        undefined,
        null,
        closetConstrained ? shortlistsByTier : undefined,
      ),
    },
  ];
  for (const item of anchorItems) {
    const dataUrl = item.imageUrl ? resolveAnchorImageDataUrl(item.imageUrl) : null;
    if (dataUrl) userContent.push({ type: 'input_image', image_url: dataUrl, detail: 'high' });
  }

  const instructions = buildGenerateOutfitsInstructions(tiersToGenerate, profile?.gender, closetConstrained, input.stylistId);
  const modelConfig = await resolveModelConfig();

  let recommendationMap: Map<OutfitTierSlug, TieredOutfitGeneration['recommendations'][number]>;

  if (closetConstrained) {
    const unionRoleIds = { keyPieces: [] as string[], shoes: [] as string[], accessories: [] as string[] };
    for (const idSets of Object.values(idSetsByTier)) {
      unionRoleIds.keyPieces.push(...idSets.keyPieces);
      unionRoleIds.shoes.push(...idSets.shoes);
      unionRoleIds.accessories.push(...idSets.accessories);
    }

    recordTiming('styling-initiated', { requestId: input.requestId, model: modelConfig.textModel });
    const aiOutput = await openAiClient.createStructuredResponse({
      schema: closetOnlyTieredOutfitGenerationSchema,
      jsonSchema: { name: 'tiered_outfit_generation_closet_only', schema: buildClosetOnlyTieredOutfitGenerationJsonSchema(unionRoleIds, tiersToGenerate.length) },
      instructions,
      userContent,
      model: modelConfig.textModel,
      feature: 'outfit-generation',
      onUsage,
    });
    recordTiming('recommendation-available', { requestId: input.requestId, model: modelConfig.textModel });

    const validationStartedAt = Date.now();
    recommendationMap = new Map(
      aiOutput.recommendations.map((recommendation) => [
        recommendation.tier,
        resolveClosetOnlyRecommendation(recommendation, idSetsByTier[recommendation.tier]!, itemsById, closetItems as ClosetOnlyItem[]),
      ]),
    );
    const validationDurationMs = Date.now() - validationStartedAt;
    recordTiming('validation-complete', { requestId: input.requestId, durationMs: validationDurationMs });
    recordTiming('wardrobe-resolution-complete', { requestId: input.requestId, durationMs: validationDurationMs });
  } else {
    recordTiming('styling-initiated', { requestId: input.requestId, model: modelConfig.textModel });
    const aiOutput = await openAiClient.createStructuredResponse({
      schema: tieredOutfitGenerationSchema,
      jsonSchema: { name: 'tiered_outfit_generation', schema: buildTieredOutfitGenerationJsonSchema() },
      instructions,
      userContent,
      model: modelConfig.textModel,
      feature: 'outfit-generation',
      onUsage,
    });
    recordTiming('recommendation-available', { requestId: input.requestId, model: modelConfig.textModel });
    const validationStartedAt = Date.now();
    recommendationMap = new Map(aiOutput.recommendations.map((recommendation) => [recommendation.tier, recommendation]));
    recordTiming('validation-complete', { requestId: input.requestId, durationMs: Date.now() - validationStartedAt });
  }

  const response: LocalOutfitResponse = {
    requestId: input.requestId,
    status: 'completed',
    generatedAt: new Date().toISOString(),
    input: {
      anchorItems: toLocalAnchorItems(anchorItems),
      anchorItemDescription: getCanonicalAnchorDescription(input),
      vibeKeywords: input.vibeKeywords?.trim() || undefined,
      anchorImagePath: input.anchorImageUrl ?? anchorItems[0]?.imageUrl ?? null,
      photoPending: input.photoPending,
      selectedTiers,
      weatherContext: input.weatherContext ?? null,
      manualSeason: input.manualSeason ?? null,
      hemisphere: input.hemisphere,
      region: input.region,
      includeBag: input.includeBag ?? false,
      includeHat: input.includeHat ?? false,
      closetOnly: closetConstrained,
      // C04: generation provenance — the wardrobe this request was
      // constrained to, and whether the starting piece was an
      // out-of-collection closet anchor allowed as an explicit exception.
      collectionId: input.collectionId ?? null,
      anchorOutsideCollection,
      additionalDetails: input.additionalDetails?.trim() || undefined,
      trendiness: input.trendiness,
      fragranceVariety: input.fragranceVariety,
      stylistId: input.stylistId,
    },
    recommendations: tiersToGenerate.map((tier) => {
      const recommendation = recommendationMap.get(tier);
      if (!recommendation) {
        throw new Error(`The AI provider did not return the ${tier} recommendation.`);
      }
      const anchorText = recommendation.anchorItem.trim() || getCanonicalAnchorDescription(input);
      const deduped = deduplicateKeyPieces(recommendation.keyPieces, anchorText);
      const compatibility = reconcileAnchorPieceCompatibility(anchorText, deduped);
      return {
        tier,
        title: recommendation.title,
        anchorItem: anchorText,
        keyPieces: compatibility.keyPieces,
        shoes: recommendation.shoes,
        accessories: recommendation.accessories,
        fitNotes: recommendation.fitNotes,
        whyItWorks:
          compatibility.droppedTitles.length > 0
            ? amendWhyItWorksForItemChange(recommendation.whyItWorks, { removedTitles: compatibility.droppedTitles })
            : recommendation.whyItWorks,
        stylingDirection: recommendation.stylingDirection,
        detailNotes: recommendation.detailNotes,
        sketchStatus: 'pending' as const,
        sketchImagePath: null,
        variantIndex: 0,
        closetItemIds: 'closetItemIds' in recommendation ? recommendation.closetItemIds : undefined,
        framework: 'framework' in recommendation ? recommendation.framework : undefined,
        fragranceRecommendations: scoreLoadedFragrancesLocally(ownedFragrances, {
          season: input.weatherContext?.season,
          temperatureC: input.weatherContext?.temperatureC,
          formalityTier: tier,
          outfitVibe: recommendation.primaryVibe,
          varietyLevel: input.fragranceVariety,
        }),
      };
    }),
  };

  // P1 decoupling: each recommendation gets its sketch jobId and is
  // registered pending BEFORE persistence, so a re-read finds the
  // recommendation with sketchStatus 'pending' + sketchJobId and can
  // re-attach the sketch by polling getOutfitSketch(jobId).
  for (const recommendation of response.recommendations) {
    const sketchJobId = randomUuid();
    recommendation.sketchJobId = sketchJobId;
    registerPendingSketchJob(sketchJobId, { requestId: input.requestId, tier: recommendation.tier, variantIndex: recommendation.variantIndex });
  }

  // Persist at recommendation-Ready — BEFORE any sketch runs. A kill
  // mid-generation now loses at most the in-flight illustrations, never
  // the complete text recommendations.
  const persistenceStartedAt = Date.now();
  await upsertGeneratedOutfit(response, database);
  recordTiming('recommendation-ready', { requestId: input.requestId, detail: { tierCount: response.recommendations.length } });
  recordTiming('persistence-complete', { requestId: input.requestId, durationMs: Date.now() - persistenceStartedAt });
  pruneOutfitHistoryLocally(database).catch((error) => console.error('[outfits] history prune failed', error));

  // Illustrations run fire-and-forget through the bounded pool; this
  // function returns now, with every sketch still pending. If the caller
  // already aborted (e.g. navigated away), cancel the jobs instead of
  // starting work nobody will see.
  const preamble = getSketchPreamble(input.requestId, response, profile, onUsage);
  const sketchJobs: TierSketchJob[] = response.recommendations.map((recommendation) => {
    const job: TierSketchJob = {
      jobId: recommendation.sketchJobId!,
      requestId: input.requestId,
      recommendation,
      preamble,
      database,
      onUsage,
      controller: new AbortController(),
    };
    trackTierSketchJob(job);
    return job;
  });
  if (options?.signal?.aborted) {
    cancelOutfitSketches(input.requestId);
  } else {
    if (options?.signal) {
      options.signal.addEventListener('abort', () => cancelOutfitSketches(input.requestId));
    }
    attachTierSketchesProgressive(sketchJobs);
  }
  return response;
}

/**
 * Regenerates one tier and returns as soon as the new recommendation is
 * Ready (persisted with sketchStatus 'pending'); its illustration runs
 * fire-and-forget through the shared registry, like generateOutfits.
 * Only the regenerated tier is sketched; siblings are untouched. A second
 * concurrent regenerate for the same (requestId, tier) returns the
 * in-flight promise instead of starting a second paid styling request.
 */
export function regenerateTierLocally(
  requestId: string,
  tier: OutfitTierSlug,
  database: AnyVestureDb,
  onUsage?: OnUsage,
): Promise<LocalOutfitResponse> {
  return dedupeInFlight(`${requestId}:${tier}`, async () => {
    try {
      return await regenerateTierLocallyInner(requestId, tier, database, onUsage);
    } catch (error) {
      recordTiming('generation-complete', { requestId, tier, outcome: 'failed' });
      void persistGenerationTimings(requestId);
      throw error;
    }
  });
}

async function regenerateTierLocallyInner(
  requestId: string,
  tier: OutfitTierSlug,
  database: AnyVestureDb,
  onUsage?: OnUsage,
): Promise<LocalOutfitResponse> {
  const existing = await findGeneratedOutfit(requestId, database);
  if (!existing) {
    throw new Error('No outfit request exists for the provided id.');
  }

  const currentRecommendation = existing.recommendations.find((item) => item.tier === tier);
  const nextVariantIndex = (currentRecommendation?.variantIndex ?? 0) + 1;
  const profile = await getProfile(database);
  const ownedFragrances = await loadOwnedFragrancesLocally(database);
  const anchorItems = getNormalizedAnchorItems({
    anchorItems: existing.input.anchorItems?.map((item) => ({ description: item.description, imageUrl: item.imagePath ?? undefined })),
    anchorItemDescription: existing.input.anchorItemDescription,
    anchorImageId: undefined,
    anchorImageUrl: existing.input.anchorImagePath ?? undefined,
  });

  // C04: same constrained-scope logic as first generation — a
  // collectionId implies closetOnly, the pool is filtered right after
  // loading, and a wardrobe that can no longer support the tier fails
  // before any paid AI call (membership changes since the original
  // generation must never silently widen the regenerate to All my
  // closet). The anchor exception is NOT re-derived here: the stored
  // anchor items are LocalAnchorItems without closet ids, so the flag
  // rides on existing.input and survives through mergedResponse.
  const closetConstrained = existing.input.closetOnly || !!existing.input.collectionId;
  const loadedClosetItems = closetConstrained ? await getClosetItems(database) : [];
  const scope = await scopeClosetItemsToWardrobe(loadedClosetItems, existing.input.collectionId ?? null, database);
  const wardrobeScopedItems = scope.scopedItems;
  // Project Rotation Package 6 (Workstream A, enforcement point 1) — same
  // availability-scoping composed after wardrobe-scoping as first
  // generation above; a regenerate must never silently draw an item that
  // has become unavailable since the original generation either.
  const regenAsOfDateKey = getLocalDayKey(new Date());
  const regenCarePreferences: CarePreferenceOverrides = closetConstrained
    ? { dressShirtMandatoryPressing: (await loadAppSettings()).dressShirtMandatoryPressing }
    : {};
  const closetItems = closetConstrained
    ? scopeGenerationItemsToAvailability(wardrobeScopedItems, regenAsOfDateKey, regenAsOfDateKey, regenCarePreferences)
    : wardrobeScopedItems;
  const itemsById = new Map((closetItems as ClosetOnlyItem[]).map((item) => [item.id, item]));

  let shortlists: ClosetOutfitSlotShortlists | undefined;
  let idSets: TierRoleIdSets | undefined;
  if (closetConstrained) {
    const temperatureC = (existing.input.weatherContext as { apparentTemperatureC?: number; temperatureC?: number } | null)?.apparentTemperatureC
      ?? (existing.input.weatherContext as { temperatureC?: number } | null)?.temperatureC ?? null;
    const { includeThermalLayer, includeOuterwear } = weatherGates(temperatureC, tier);
    const built = buildTierRoleShortlists({
      closetItems: closetItems as ClosetOnlyItem[],
      tier,
      includeThermalLayer,
      includeOuterwear,
      includeHat: !!existing.input.includeHat,
      includeBag: !!existing.input.includeBag,
    });
    shortlists = built.forPrompt;
    idSets = built.idSets;
    if (scope.collectionId) {
      const missing: string[] = [];
      if (idSets.keyPieces.size === 0) missing.push('key pieces');
      if (idSets.shoes.size === 0) missing.push('shoes');
      if (missing.length > 0) {
        const wardrobeOnly = buildTierRoleShortlists({
          closetItems: wardrobeScopedItems as ClosetOnlyItem[],
          tier,
          includeThermalLayer,
          includeOuterwear,
          includeHat: !!existing.input.includeHat,
          includeBag: !!existing.input.includeBag,
        });
        const isAvailabilityCaused =
          (idSets.keyPieces.size === 0 ? wardrobeOnly.idSets.keyPieces.size > 0 : true) &&
          (idSets.shoes.size === 0 ? wardrobeOnly.idSets.shoes.size > 0 : true);
        if (isAvailabilityCaused) {
          throw new InsufficientAvailableInventoryError(
            `Too many of your pieces for ${humanJoinMissing(missing)} are currently unavailable to build a ${formatTierLabel(tier)} outfit.`,
          );
        }
        throw new CollectionCannotSupportError(
          scope.collectionId,
          scope.wardrobeName!,
          tierCannotSupportDetail(formatTierLabel(tier), missing),
        );
      }
    }
  }

  // buildRegenerateTierUserPrompt's `existing` param expects the backend's
  // OutfitResponse shape (anchorImageUrl/anchorItems[].imageUrl, not this
  // repository's anchorImagePath/imagePath naming) -- remapped explicitly
  // here rather than force-cast, so the prompt's "hasAnchorImage"/"hasImage"
  // text stays accurate instead of silently reading as false.
  const existingForPrompt: Parameters<typeof buildRegenerateTierUserPrompt>[0]['existing'] = {
    ...existing,
    input: {
      ...existing.input,
      anchorImageUrl: existing.input.anchorImagePath ?? undefined,
      anchorItems: existing.input.anchorItems?.map((item) => ({ description: item.description, imageUrl: item.imagePath ?? undefined })),
    },
  } as unknown as Parameters<typeof buildRegenerateTierUserPrompt>[0]['existing'];

  const userContent: Array<{ type: 'input_text'; text: string } | { type: 'input_image'; image_url: string; detail?: 'low' | 'high' | 'auto' }> = [
    {
      type: 'input_text',
      text: buildRegenerateTierUserPrompt({
        profile,
        existing: existingForPrompt,
        tier,
        styleGuideContext: undefined,
        seasonalTrends: null,
        shortlists,
      }),
    },
  ];
  for (const item of anchorItems) {
    const dataUrl = item.imageUrl ? resolveAnchorImageDataUrl(item.imageUrl) : null;
    if (dataUrl) userContent.push({ type: 'input_image', image_url: dataUrl, detail: 'high' });
  }

  // The stored input keeps stylistId as a plain string (rawResponse JSON
  // snapshot); it was a StylistId when saved, so this narrows it back.
  const instructions = buildRegenerateTierInstructions(profile?.gender, closetConstrained, existing.input.stylistId as StylistId | undefined);
  const modelConfig = await resolveModelConfig();

  let regeneratedRecommendation: TieredOutfitGeneration['recommendations'][number];

  if (closetConstrained && idSets) {
    recordTiming('styling-initiated', { requestId, tier, model: modelConfig.textModel });
    const aiOutput = await openAiClient.createStructuredResponse({
      schema: closetOnlySingleTierRegenerationSchema,
      jsonSchema: { name: 'single_tier_regeneration_closet_only', schema: buildClosetOnlySingleTierRegenerationJsonSchema({ keyPieces: [...idSets.keyPieces], shoes: [...idSets.shoes], accessories: [...idSets.accessories] }) },
      instructions,
      userContent,
      model: modelConfig.textModel,
      feature: 'tier-regeneration',
      onUsage,
    });
    recordTiming('recommendation-available', { requestId, tier, model: modelConfig.textModel });
    const validationStartedAt = Date.now();
    regeneratedRecommendation = resolveClosetOnlyRecommendation(aiOutput.recommendation, idSets, itemsById, closetItems as ClosetOnlyItem[]);
    const validationDurationMs = Date.now() - validationStartedAt;
    recordTiming('validation-complete', { requestId, tier, durationMs: validationDurationMs });
    recordTiming('wardrobe-resolution-complete', { requestId, tier, durationMs: validationDurationMs });
  } else {
    recordTiming('styling-initiated', { requestId, tier, model: modelConfig.textModel });
    const aiOutput = await openAiClient.createStructuredResponse({
      schema: singleTierRegenerationSchema,
      jsonSchema: { name: 'single_tier_regeneration', schema: buildSingleTierRegenerationJsonSchema() },
      instructions,
      userContent,
      model: modelConfig.textModel,
      feature: 'tier-regeneration',
      onUsage,
    });
    recordTiming('recommendation-available', { requestId, tier, model: modelConfig.textModel });
    const validationStartedAt = Date.now();
    regeneratedRecommendation = aiOutput.recommendation;
    recordTiming('validation-complete', { requestId, tier, durationMs: Date.now() - validationStartedAt });
  }

  const anchorText = regeneratedRecommendation.anchorItem.trim() || existing.input.anchorItemDescription;
  const dedupedRegen = deduplicateKeyPieces(regeneratedRecommendation.keyPieces, anchorText);
  const regenCompatibility = reconcileAnchorPieceCompatibility(anchorText, dedupedRegen);
  const newRecommendation: LocalTierRecommendation = {
    tier,
    title: regeneratedRecommendation.title,
    anchorItem: anchorText,
    keyPieces: regenCompatibility.keyPieces,
    shoes: regeneratedRecommendation.shoes,
    accessories: regeneratedRecommendation.accessories,
    fitNotes: regeneratedRecommendation.fitNotes,
    whyItWorks:
      regenCompatibility.droppedTitles.length > 0
        ? amendWhyItWorksForItemChange(regeneratedRecommendation.whyItWorks, { removedTitles: regenCompatibility.droppedTitles })
        : regeneratedRecommendation.whyItWorks,
    stylingDirection: regeneratedRecommendation.stylingDirection,
    detailNotes: regeneratedRecommendation.detailNotes,
    sketchStatus: 'pending',
    sketchImagePath: null,
    variantIndex: nextVariantIndex,
    closetItemIds: 'closetItemIds' in regeneratedRecommendation ? regeneratedRecommendation.closetItemIds : undefined,
    framework: 'framework' in regeneratedRecommendation ? regeneratedRecommendation.framework : undefined,
    // D15: fragrance picks are part of the tier's composition — re-score
    // them from the original request's inputs instead of wiping the tier's
    // picks (the previous `[]` silently dropped them on every regenerate).
    fragranceRecommendations: scoreLoadedFragrancesLocally(ownedFragrances, {
      season: (existing.input.weatherContext as GenerateOutfitsRequest['weatherContext'])?.season,
      temperatureC: (existing.input.weatherContext as GenerateOutfitsRequest['weatherContext'])?.temperatureC,
      formalityTier: tier,
      outfitVibe: regeneratedRecommendation.primaryVibe,
      varietyLevel: existing.input.fragranceVariety,
    }),
  };

  const mergedResponse: LocalOutfitResponse = {
    ...existing,
    generatedAt: new Date().toISOString(),
    recommendations: existing.recommendations.map((r) => (r.tier === tier ? newRecommendation : r)),
  };

  // D15: regenerate through the SAME preamble first generation uses —
  // vision-derived anchor description + anti-drift + color lock, the real
  // subject brief (with hasIdentityReference), and the headshot — instead
  // of the null/'' sketch inputs that silently produced a generic-figure
  // sketch with no anchor fidelity. Same one vision call as a fresh
  // generation, not a new generation stage. Only the regenerated tier is
  // sketched; siblings are untouched.
  //
  // P1 decoupling: the regenerated recommendation is persisted Ready
  // (pending sketch) BEFORE its illustration starts, and the sketch runs
  // fire-and-forget through the shared registry.
  const sketchJobId = randomUuid();
  newRecommendation.sketchJobId = sketchJobId;
  registerPendingSketchJob(sketchJobId, { requestId, tier, variantIndex: newRecommendation.variantIndex });
  const persistenceStartedAt = Date.now();
  await upsertGeneratedOutfit({ ...mergedResponse, recommendations: [newRecommendation] }, database);
  recordTiming('recommendation-ready', { requestId, tier });
  recordTiming('persistence-complete', { requestId, tier, durationMs: Date.now() - persistenceStartedAt });
  const sketchJob: TierSketchJob = {
    jobId: sketchJobId,
    requestId,
    recommendation: newRecommendation,
    preamble: getSketchPreamble(requestId, mergedResponse, profile, onUsage),
    database,
    onUsage,
    controller: new AbortController(),
  };
  trackTierSketchJob(sketchJob);
  attachTierSketchesProgressive([sketchJob]);
  return findGeneratedOutfit(existing.requestId, database) as Promise<LocalOutfitResponse>;
}

/**
 * Deletes history beyond HISTORY_RETENTION_LIMIT, skipping anything
 * currently favourited or assigned to a week day. Safe to call repeatedly
 * — a delete of an already-deleted id is a no-op.
 */
export async function pruneOutfitHistoryLocally(database: AnyVestureDb, keep: number = HISTORY_RETENTION_LIMIT): Promise<number> {
  const beyondLimit = await findHistoryRequestIdsBeyondLimit(keep, database);
  if (beyondLimit.length === 0) return 0;
  const protectedIds = await findProtectedRequestIds(beyondLimit, database);
  const toDelete = beyondLimit.filter((id) => !protectedIds.has(id));
  if (toDelete.length === 0) return 0;
  return deleteOutfitsByRequestIds(toDelete, database);
}
