import { describe, expect, it, vi, beforeEach } from 'vitest';

import { getSketchJob, getSketchJobState } from '@/lib/closet-ai/closet-sketch-job-registry';
import { getTimings, clear as clearTimings } from '@/lib/generation-timing';
import type { LocalOutfitResponse, LocalTierRecommendation } from '@/lib/db/repositories/outfits.repository';
import type { GenerateOutfitsRequest, OutfitTierSlug } from '@/domain/contracts/outfits.contracts';

// ── What this file is ───────────────────────────────────────────────────────
//
// Corrective Pass Phase 2 (P1 decoupling): proves generateOutfitsLocally /
// regenerateTierLocally return recommendations Ready (persisted, pending
// sketches) BEFORE any illustration completes, that sketches resolve
// independently into the shared registry + a per-sketch row write, and
// that cancellation / retry / dedupe behave per the Phase 1 design.
// Generation responses are mocked (no BYOK key on this VM); the real
// prompt builders, schemas, registry, timing recorder, and concurrency
// runner execute, so the wiring under test is the production one.

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void; reject: (error: unknown) => void };

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const {
  createStructuredResponseMock,
  generateTierSketchMock,
  resolveModelConfigMock,
  getProfileMock,
  getClosetItemsMock,
  loadOwnedFragrancesMock,
  scoreLoadedFragrancesMock,
  upsertGeneratedOutfitMock,
  updateTierSketchMock,
  findGeneratedOutfitMock,
  resolveAnchorDescriptionMock,
  getWardrobeCollectionByIdMock,
  getWardrobeCollectionItemIdsMock,
} = vi.hoisted(() => ({
  createStructuredResponseMock: vi.fn(),
  generateTierSketchMock: vi.fn(),
  resolveModelConfigMock: vi.fn(),
  getProfileMock: vi.fn(),
  getClosetItemsMock: vi.fn(),
  loadOwnedFragrancesMock: vi.fn(),
  scoreLoadedFragrancesMock: vi.fn(),
  upsertGeneratedOutfitMock: vi.fn(),
  updateTierSketchMock: vi.fn(),
  findGeneratedOutfitMock: vi.fn(),
  resolveAnchorDescriptionMock: vi.fn(),
  getWardrobeCollectionByIdMock: vi.fn(),
  getWardrobeCollectionItemIdsMock: vi.fn(),
}));

vi.mock('@/lib/ai/openai-client', () => ({
  openAiClient: { createStructuredResponse: createStructuredResponseMock, generateImage: vi.fn() },
}));

vi.mock('@/lib/ai/model-config', () => ({
  resolveModelConfig: resolveModelConfigMock,
}));

vi.mock('@/lib/generation-errors', () => ({
  classifyGenerationError: (error: unknown) => ({
    code: 'GENERATION_FAILED',
    message: error instanceof Error ? error.message : 'Generation failed.',
  }),
}));

vi.mock('@/lib/closet-ai/closet-ai-service', () => ({
  localImageToDataUrl: () => 'data:image/jpeg;base64,AAAA',
}));

vi.mock('@/lib/images/headshot-data-url', () => ({
  resolveHeadshotDataUrl: () => null,
}));

vi.mock('@/lib/images/local-image-store', () => ({
  imageUriFor: (path: string) => `file:///${path}`,
}));

vi.mock('@/lib/db/repositories/profiles.repository', () => ({
  getProfile: getProfileMock,
}));

vi.mock('@/lib/db/repositories/closet-items.repository', () => ({
  getClosetItems: getClosetItemsMock,
}));

// C04: the REAL scope function runs in these tests — only its two
// repository reads are mocked, so pool filtering + the missing-wardrobe
// throw are exercised for real. The scope helper itself is unit-tested
// in lib/wardrobes/__tests__/wardrobe-scope.test.ts.
vi.mock('@/lib/db/repositories/collections.repository', () => ({
  getWardrobeCollectionById: getWardrobeCollectionByIdMock,
  getWardrobeCollectionItemIds: getWardrobeCollectionItemIdsMock,
}));

vi.mock('@/lib/fragrances-ai/load-owned-fragrances', () => ({
  loadOwnedFragrancesLocally: loadOwnedFragrancesMock,
  scoreLoadedFragrancesLocally: scoreLoadedFragrancesMock,
}));

vi.mock('@/lib/db/repositories/outfits.repository', () => ({
  upsertGeneratedOutfit: upsertGeneratedOutfitMock,
  updateTierSketch: updateTierSketchMock,
  findGeneratedOutfit: findGeneratedOutfitMock,
  findHistoryRequestIdsBeyondLimit: vi.fn().mockResolvedValue([]),
  findProtectedRequestIds: vi.fn().mockResolvedValue(new Set()),
  deleteOutfitsByRequestIds: vi.fn().mockResolvedValue(0),
}));

vi.mock('../anchor-description-service', () => ({
  resolveAnchorDescriptionForSketchCached: resolveAnchorDescriptionMock,
  baseRequestIdForAnchorCache: (requestId: string) => requestId.replace(/-v\d+$/, ''),
}));

vi.mock('../tier-sketch-service', () => ({
  generateTierSketchLocally: generateTierSketchMock,
}));

vi.mock('@/domain/closet/body-type-severity', () => ({
  buildSubjectRenderingBrief: () => ({ block: 'slim neutral fashion figure' }),
}));

const {
  generateOutfitsLocally,
  regenerateTierLocally,
  retryOutfitSketch,
  cancelOutfitSketches,
  isOutfitGenerationInFlight,
} = await import('../outfits-generation-service');

// ── Fakes ───────────────────────────────────────────────────────────────────

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** In-memory stand-in for the outfits repository: upsert persists, find re-reads, updateTierSketch writes per-sketch completion. */
const persistedResponses = new Map<string, LocalOutfitResponse>();

function storeUpsert(response: LocalOutfitResponse) {
  const stored = persistedResponses.get(response.requestId);
  if (!stored) {
    persistedResponses.set(response.requestId, clone(response));
    return;
  }
  for (const rec of response.recommendations) {
    const index = stored.recommendations.findIndex((r) => r.tier === rec.tier);
    if (index >= 0) stored.recommendations[index] = clone(rec);
    else stored.recommendations.push(clone(rec));
  }
  stored.generatedAt = response.generatedAt;
}

type StructuredResult = { recommendations: Array<Record<string, unknown>>; recommendation?: Record<string, unknown> };

const structuredQueue: Array<Deferred<StructuredResult>> = [];
const sketchDeferreds = new Map<string, Array<Deferred<{ imagePath: string; thumbnailPath: string; mimeType: string }>>>();
const sketchCalls: Array<{ requestId: string; tier: OutfitTierSlug }> = [];

function tierRec(tier: OutfitTierSlug) {
  const piece = (name: string) => ({ display_name: name, metadata: null });
  return {
    tier,
    title: `${tier} look`,
    anchorItem: 'Navy unstructured blazer',
    keyPieces: [piece('White Oxford shirt'), piece('Charcoal trousers')],
    shoes: [piece('Brown leather loafers')],
    accessories: [piece('Leather belt')],
    fitNotes: ['True to size'],
    whyItWorks: 'Clean and simple.',
    stylingDirection: 'Keep it relaxed.',
    detailNotes: ['Roll the sleeves'],
    primaryVibe: 'refined',
  };
}

function structuredOutput(tiers: OutfitTierSlug[]) {
  return { recommendations: tiers.map(tierRec) };
}

function sketchDeferredFor(requestId: string, tier: OutfitTierSlug) {
  const key = `${requestId}:${tier}`;
  let list = sketchDeferreds.get(key);
  if (!list) {
    list = [];
    sketchDeferreds.set(key, list);
  }
  const d = deferred<{ imagePath: string; thumbnailPath: string; mimeType: string }>();
  list.push(d);
  return d;
}

function inputFor(requestId: string, tiers: OutfitTierSlug[]): GenerateOutfitsRequest {
  return {
    requestId,
    anchorItems: [{ description: 'Navy unstructured blazer' }],
    anchorItemDescription: 'Navy unstructured blazer',
    photoPending: false,
    selectedTiers: tiers,
    closetOnly: false,
  };
}

const mockProfile = {
  id: 'profile-1',
  gender: 'man',
  bodyType: null,
  fitTendency: null,
  heightCm: 180,
  weightKg: 80,
  weightDistribution: null,
  skinTone: null,
  hairColor: null,
  headshotImagePath: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const db = {} as never;

beforeEach(() => {
  persistedResponses.clear();
  structuredQueue.length = 0;
  sketchDeferreds.clear();
  sketchCalls.length = 0;
  clearTimings();
  for (const mock of [
    createStructuredResponseMock,
    generateTierSketchMock,
    resolveModelConfigMock,
    getProfileMock,
    getClosetItemsMock,
    loadOwnedFragrancesMock,
    scoreLoadedFragrancesMock,
    upsertGeneratedOutfitMock,
    updateTierSketchMock,
    findGeneratedOutfitMock,
    resolveAnchorDescriptionMock,
    getWardrobeCollectionByIdMock,
    getWardrobeCollectionItemIdsMock,
  ]) {
    mock.mockReset();
  }

  // C04 defaults: a "Business wardrobe" holding the shirt, trousers and
  // shoes — but NOT the blazer, which stays in the closet outside it.
  getWardrobeCollectionByIdMock.mockResolvedValue({
    id: 'wardrobe-1',
    name: 'Business wardrobe',
    description: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    deletedAt: null,
  });
  getWardrobeCollectionItemIdsMock.mockResolvedValue(new Set(['shirt-1', 'trousers-1', 'shoes-1']));

  resolveModelConfigMock.mockResolvedValue({
    textModel: 'gpt-4o-mini',
    outfitSketchModel: 'gpt-image-2.6-sunburst',
    outfitSketchQuality: 'high',
    imageModelFallbacks: [],
  });
  getProfileMock.mockResolvedValue(mockProfile);
  getClosetItemsMock.mockResolvedValue([]);
  loadOwnedFragrancesMock.mockResolvedValue([]);
  scoreLoadedFragrancesMock.mockReturnValue([]);
  resolveAnchorDescriptionMock.mockResolvedValue({
    description: 'Navy single-breasted unstructured blazer',
    antiDrift: 'not double-breasted',
    colorMetadata: null,
  });

  createStructuredResponseMock.mockImplementation(() => {
    const next = structuredQueue.shift();
    if (!next) throw new Error('no structured response deferred queued');
    return next.promise;
  });
  generateTierSketchMock.mockImplementation(
    async (requestId: string, _a: unknown, _b: unknown, _c: unknown, _d: unknown, recommendation: LocalTierRecommendation) => {
      sketchCalls.push({ requestId, tier: recommendation.tier });
      const list = sketchDeferreds.get(`${requestId}:${recommendation.tier}`);
      const next = list?.shift();
      if (!next) throw new Error(`no sketch deferred queued for ${requestId}:${recommendation.tier}`);
      return next.promise;
    },
  );
  upsertGeneratedOutfitMock.mockImplementation(async (response: LocalOutfitResponse) => {
    storeUpsert(response);
  });
  updateTierSketchMock.mockImplementation(
    async (
      requestId: string,
      tier: OutfitTierSlug,
      patch: { sketchStatus: 'pending' | 'ready' | 'failed'; sketchImagePath: string | null; sketchErrorMessage?: string | null },
    ) => {
      const stored = persistedResponses.get(requestId);
      const rec = stored?.recommendations.find((r) => r.tier === tier);
      if (rec) {
        rec.sketchStatus = patch.sketchStatus;
        rec.sketchImagePath = patch.sketchImagePath;
        rec.sketchErrorMessage = patch.sketchErrorMessage ?? null;
      }
    },
  );
  findGeneratedOutfitMock.mockImplementation(async (requestId: string) => {
    const stored = persistedResponses.get(requestId);
    return stored ? clone(stored) : null;
  });
});

describe('generateOutfitsLocally — progressive delivery (P1 decoupling)', () => {
  it('returns recommendations Ready (persisted, pending sketches) before any illustration completes', async () => {
    const requestId = 'req-ready-first';
    const dStructured = deferred<StructuredResult>();
    structuredQueue.push(dStructured);
    sketchDeferredFor(requestId, 'smart-casual');

    const resultPromise = generateOutfitsLocally(inputFor(requestId, ['smart-casual']), db);
    await flush();
    dStructured.resolve(structuredOutput(['smart-casual']));

    const result = await resultPromise;
    const [rec] = result.recommendations;
    expect(rec?.sketchStatus).toBe('pending');
    expect(rec?.sketchJobId).toBeTruthy();
    expect(rec?.title).toBe('smart-casual look');

    // Persisted at Ready, BEFORE the sketch completed — the mid-generation
    // kill that used to lose the whole text recommendation now loses
    // nothing: a re-read finds it pending with its jobId.
    expect(upsertGeneratedOutfitMock).toHaveBeenCalledTimes(1);
    const persistedArg = upsertGeneratedOutfitMock.mock.calls[0]?.[0] as LocalOutfitResponse;
    expect(persistedArg.recommendations[0]?.sketchStatus).toBe('pending');
    expect(persistedArg.recommendations[0]?.sketchJobId).toBe(rec?.sketchJobId);
    const reread = await findGeneratedOutfitMock(requestId);
    expect(reread?.recommendations[0]?.sketchStatus).toBe('pending');
    expect(reread?.recommendations[0]?.sketchJobId).toBe(rec?.sketchJobId);

    // The sketch job is still Queued/Generating in the registry.
    const jobId = rec!.sketchJobId!;
    expect(getSketchJob(jobId)).toEqual({ sketchStatus: 'pending', sketchImageUrl: null });
    expect(['queued', 'generating']).toContain(getSketchJobState(jobId));

    // Timing: text stages recorded at return time; illustration not yet complete.
    const stages = getTimings(requestId).map((t) => t.stage);
    expect(stages).toContain('styling-initiated');
    expect(stages).toContain('recommendation-available');
    expect(stages).toContain('recommendation-ready');
    expect(stages).toContain('persistence-complete');
    expect(stages).not.toContain('illustration-complete');
  });

  it('resolves sketches out of order, each attaching to the right tier by requestId (never index)', async () => {
    const requestId = 'req-out-of-order';
    const dStructured = deferred<StructuredResult>();
    structuredQueue.push(dStructured);
    const dBusiness = sketchDeferredFor(requestId, 'business');
    const dSmart = sketchDeferredFor(requestId, 'smart-casual');
    const dCasual = sketchDeferredFor(requestId, 'casual');

    const resultPromise = generateOutfitsLocally(inputFor(requestId, ['business', 'smart-casual', 'casual']), db);
    await flush();
    dStructured.resolve(structuredOutput(['business', 'smart-casual', 'casual']));
    const result = await resultPromise;
    await flush();
    expect(sketchCalls).toHaveLength(3);

    const jobByTier = new Map(result.recommendations.map((r) => [r.tier, r.sketchJobId!]));

    // Casual resolves FIRST — it must attach to casual, not to slot 0.
    dCasual.resolve({ imagePath: 'tier-sketch/casual.jpg', thumbnailPath: 'tier-sketch/casual-thumb.jpg', mimeType: 'image/jpeg' });
    await vi.waitFor(() => expect(getSketchJob(jobByTier.get('casual')!)?.sketchStatus).toBe('ready'));
    expect(getSketchJob(jobByTier.get('business')!)?.sketchStatus).toBe('pending');
    expect(getSketchJob(jobByTier.get('smart-casual')!)?.sketchStatus).toBe('pending');
    expect(updateTierSketchMock).toHaveBeenCalledWith(requestId, 'casual', { sketchStatus: 'ready', sketchImagePath: 'tier-sketch/casual.jpg' }, db);
    expect(getSketchJob(jobByTier.get('casual')!)?.sketchImageUrl).toBe('file:///tier-sketch/casual.jpg');

    dBusiness.resolve({ imagePath: 'tier-sketch/business.jpg', thumbnailPath: 'tier-sketch/business-thumb.jpg', mimeType: 'image/jpeg' });
    dSmart.resolve({ imagePath: 'tier-sketch/smart.jpg', thumbnailPath: 'tier-sketch/smart-thumb.jpg', mimeType: 'image/jpeg' });
    await vi.waitFor(() => expect(getSketchJob(jobByTier.get('business')!)?.sketchStatus).toBe('ready'));
    await vi.waitFor(() => expect(getSketchJob(jobByTier.get('smart-casual')!)?.sketchStatus).toBe('ready'));

    // Per-sketch writes landed on the right rows.
    const writes = updateTierSketchMock.mock.calls.map((c) => [c[0], c[1], (c[2] as { sketchStatus: string }).sketchStatus]);
    expect(writes).toContainEqual([requestId, 'casual', 'ready']);
    expect(writes).toContainEqual([requestId, 'business', 'ready']);
    expect(writes).toContainEqual([requestId, 'smart-casual', 'ready']);
    // All terminal: the timing record completes.
    expect(getTimings(requestId).map((t) => t.stage)).toContain('generation-complete');
  });

  it('delivers slot 1 before slot 2 text completes, with slot 1 sketch running while slot 2 text is in flight', async () => {
    const slot1 = deferred<StructuredResult>();
    const slot2 = deferred<StructuredResult>();
    structuredQueue.push(slot1, slot2);
    sketchDeferredFor('req-slot-1', 'smart-casual');
    sketchDeferredFor('req-slot-2', 'smart-casual');

    const p1 = generateOutfitsLocally(inputFor('req-slot-1', ['smart-casual']), db);
    const p2 = generateOutfitsLocally(inputFor('req-slot-2', ['smart-casual']), db);
    await flush();
    await flush();
    // Both text calls are in flight (sequential text dependency is the
    // UI's loop; the service must not serialize one slot's whole call
    // behind the other's illustration).
    expect(createStructuredResponseMock).toHaveBeenCalledTimes(2);

    slot1.resolve(structuredOutput(['smart-casual']));
    const first = await p1;
    expect(first.recommendations[0]?.sketchStatus).toBe('pending');

    // Slot 1's sketch already started while slot 2's text is still pending.
    await flush();
    expect(sketchCalls).toContainEqual({ requestId: 'req-slot-1', tier: 'smart-casual' });
    let p2Settled = false;
    void p2.then(() => { p2Settled = true; });
    await flush();
    expect(p2Settled).toBe(false);

    slot2.resolve(structuredOutput(['smart-casual']));
    const second = await p2;
    expect(second.recommendations[0]?.sketchStatus).toBe('pending');
  });

  it('partial recommendation failure: one slot fails, its sibling is unaffected', async () => {
    const slot1 = deferred<StructuredResult>();
    const slot2 = deferred<StructuredResult>();
    structuredQueue.push(slot1, slot2);
    sketchDeferredFor('req-fail-2', 'smart-casual');

    const p1 = generateOutfitsLocally(inputFor('req-fail-1', ['smart-casual']), db);
    const p2 = generateOutfitsLocally(inputFor('req-fail-2', ['smart-casual']), db);
    await flush();
    slot1.reject(new Error('styling provider unavailable'));
    await expect(p1).rejects.toThrow('styling provider unavailable');

    slot2.resolve(structuredOutput(['smart-casual']));
    const second = await p2;
    expect(second.recommendations[0]?.sketchStatus).toBe('pending');
    expect(second.recommendations[0]?.title).toBe('smart-casual look');
    // The failed slot never registered a sketch job or persisted anything.
    expect(upsertGeneratedOutfitMock).toHaveBeenCalledTimes(1);
    expect((upsertGeneratedOutfitMock.mock.calls[0]?.[0] as LocalOutfitResponse).requestId).toBe('req-fail-2');
  });

  it('illustration failure does not lose the recommendation', async () => {
    const requestId = 'req-sketch-fails';
    const dStructured = deferred<StructuredResult>();
    structuredQueue.push(dStructured);
    const dSketch = sketchDeferredFor(requestId, 'smart-casual');

    const resultPromise = generateOutfitsLocally(inputFor(requestId, ['smart-casual']), db);
    await flush();
    dStructured.resolve(structuredOutput(['smart-casual']));
    const result = await resultPromise;
    const jobId = result.recommendations[0]!.sketchJobId!;

    dSketch.reject(new Error('image model rate limited'));
    await vi.waitFor(() => expect(getSketchJobState(jobId)).toBe('failed'));
    expect(getSketchJob(jobId)).toMatchObject({ sketchStatus: 'failed', sketchImageUrl: null });
    expect(getSketchJob(jobId)?.sketchErrorMessage).toContain('image model rate limited');
    expect(updateTierSketchMock).toHaveBeenCalledWith(
      requestId,
      'smart-casual',
      { sketchStatus: 'failed', sketchImagePath: null, sketchErrorMessage: 'image model rate limited' },
      db,
    );

    // The recommendation itself was persisted Ready before the sketch
    // failed, and the persisted row still holds it.
    const reread = await findGeneratedOutfitMock(requestId);
    expect(reread?.recommendations[0]?.title).toBe('smart-casual look');
  });

  it('cancellation preserves completed results and marks outstanding jobs Cancelled', async () => {
    const requestId = 'req-cancel';
    const dStructured = deferred<StructuredResult>();
    structuredQueue.push(dStructured);
    const dBusiness = sketchDeferredFor(requestId, 'business');
    const dSmart = sketchDeferredFor(requestId, 'smart-casual');
    const dCasual = sketchDeferredFor(requestId, 'casual');

    const resultPromise = generateOutfitsLocally(inputFor(requestId, ['business', 'smart-casual', 'casual']), db);
    await flush();
    dStructured.resolve(structuredOutput(['business', 'smart-casual', 'casual']));
    const result = await resultPromise;
    await flush();
    const jobByTier = new Map(result.recommendations.map((r) => [r.tier, r.sketchJobId!]));

    // First illustration completes, then the user cancels.
    dBusiness.resolve({ imagePath: 'tier-sketch/business.jpg', thumbnailPath: 'tier-sketch/business-thumb.jpg', mimeType: 'image/jpeg' });
    await vi.waitFor(() => expect(getSketchJobState(jobByTier.get('business')!)).toBe('ready'));

    const cancelled = cancelOutfitSketches(requestId);
    expect(cancelled.sort()).toEqual([jobByTier.get('smart-casual')!, jobByTier.get('casual')!].sort());
    expect(getSketchJobState(jobByTier.get('smart-casual')!)).toBe('cancelled');
    expect(getSketchJobState(jobByTier.get('casual')!)).toBe('cancelled');

    // Late results for cancelled jobs are NOT applied.
    const writesBefore = updateTierSketchMock.mock.calls.length;
    dSmart.resolve({
      imagePath: 'tier-sketch/smart.jpg', thumbnailPath: 'tier-sketch/smart-thumb.jpg', mimeType: 'image/jpeg',
    });
    dCasual.resolve({
      imagePath: 'tier-sketch/casual.jpg', thumbnailPath: 'tier-sketch/casual-thumb.jpg', mimeType: 'image/jpeg',
    });
    await flush();
    await flush();
    expect(getSketchJobState(jobByTier.get('smart-casual')!)).toBe('cancelled');
    expect(getSketchJobState(jobByTier.get('casual')!)).toBe('cancelled');
    expect(updateTierSketchMock.mock.calls.length).toBe(writesBefore);
    // The completed illustration is untouched.
    expect(getSketchJob(jobByTier.get('business')!)?.sketchStatus).toBe('ready');
  });

  it('retry re-runs only the illustration — no new styling request, no new vision call', async () => {
    const requestId = 'req-retry';
    const dStructured = deferred<StructuredResult>();
    structuredQueue.push(dStructured);
    const dSketch = sketchDeferredFor(requestId, 'smart-casual');

    const resultPromise = generateOutfitsLocally(inputFor(requestId, ['smart-casual']), db);
    await flush();
    dStructured.resolve(structuredOutput(['smart-casual']));
    const result = await resultPromise;
    const jobId = result.recommendations[0]!.sketchJobId!;

    dSketch.reject(new Error('image model rate limited'));
    await vi.waitFor(() => expect(getSketchJobState(jobId)).toBe('failed'));
    expect(createStructuredResponseMock).toHaveBeenCalledTimes(1);
    expect(resolveAnchorDescriptionMock).toHaveBeenCalledTimes(1);

    // Queue the retry's sketch, then retry.
    const dRetry = sketchDeferredFor(requestId, 'smart-casual');
    const retried = await retryOutfitSketch(requestId, 'smart-casual', db);
    expect(retried).toEqual({ jobId, sketchStatus: 'pending' });
    expect(getSketchJobState(jobId)).toBe('generating');
    expect(createStructuredResponseMock).toHaveBeenCalledTimes(1);
    expect(resolveAnchorDescriptionMock).toHaveBeenCalledTimes(1);
    expect(generateTierSketchMock).toHaveBeenCalledTimes(2);

    dRetry.resolve({ imagePath: 'tier-sketch/smart-retry.jpg', thumbnailPath: 'tier-sketch/smart-retry-thumb.jpg', mimeType: 'image/jpeg' });
    await vi.waitFor(() => expect(getSketchJobState(jobId)).toBe('ready'));
    expect(getSketchJob(jobId)?.sketchImageUrl).toBe('file:///tier-sketch/smart-retry.jpg');
  });

  it('duplicate submission: concurrent calls for the same requestId share one paid styling request', async () => {
    const requestId = 'req-dupe';
    const dStructured = deferred<StructuredResult>();
    structuredQueue.push(dStructured);
    sketchDeferredFor(requestId, 'smart-casual');

    const p1 = generateOutfitsLocally(inputFor(requestId, ['smart-casual']), db);
    const p2 = generateOutfitsLocally(inputFor(requestId, ['smart-casual']), db);
    expect(p1).toBe(p2);
    expect(isOutfitGenerationInFlight(requestId)).toBe(true);
    await flush();
    expect(createStructuredResponseMock).toHaveBeenCalledTimes(1);

    dStructured.resolve(structuredOutput(['smart-casual']));
    const [first, second] = await Promise.all([p1, p2]);
    expect(first).toBe(second);
    expect(isOutfitGenerationInFlight(requestId)).toBe(false);
  });

  it('navigation away: no orphaned regeneration on re-read', async () => {
    const requestId = 'req-navigate-away';
    const dStructured = deferred<StructuredResult>();
    structuredQueue.push(dStructured);
    sketchDeferredFor(requestId, 'smart-casual');

    const resultPromise = generateOutfitsLocally(inputFor(requestId, ['smart-casual']), db);
    await flush();
    dStructured.resolve(structuredOutput(['smart-casual']));
    await resultPromise;

    // The screen unmounts / the user navigates away; a later re-read only
    // reads the persisted row — it must not start a second paid request.
    const callsBefore = createStructuredResponseMock.mock.calls.length;
    const reread = await findGeneratedOutfitMock(requestId);
    expect(reread?.recommendations[0]?.sketchStatus).toBe('pending');
    expect(reread?.recommendations[0]?.sketchJobId).toBeTruthy();
    await flush();
    await flush();
    expect(createStructuredResponseMock.mock.calls.length).toBe(callsBefore);
  });
});

// Replaces the deleted services/outfits/__tests__/api-outfits-service.test.ts
// (the backend api-outfits-service.ts it covered no longer exists —
// backend removed). That test only proved stylistId reached the HTTP
// request body; this proves the stronger, actually-meaningful thing on
// the on-device path that's now the only path: the selected stylist's
// persona rules actually land in the real prompt text sent to the model
// (persona construction itself is proven separately in
// stylist-generation-persona.prompts.test.ts; this is the integration
// point that was at risk of silently breaking).
describe('generateOutfitsLocally — stylistId reaches the real prompt (R4-A)', () => {
  it('includes the stylist persona block in instructions when stylistId is set', async () => {
    const requestId = 'req-stylist-vittorio';
    const dStructured = deferred<StructuredResult>();
    structuredQueue.push(dStructured);
    sketchDeferredFor(requestId, 'smart-casual');

    const resultPromise = generateOutfitsLocally({ ...inputFor(requestId, ['smart-casual']), stylistId: 'vittorio' }, db);
    await flush();
    dStructured.resolve(structuredOutput(['smart-casual']));
    await resultPromise;

    const [[call]] = createStructuredResponseMock.mock.calls;
    expect((call as { instructions: string }).instructions).toContain('STYLIST PERSONA — VITTORIO');
  });

  it('omits any stylist persona block when stylistId is not set', async () => {
    const requestId = 'req-stylist-none';
    const dStructured = deferred<StructuredResult>();
    structuredQueue.push(dStructured);
    sketchDeferredFor(requestId, 'smart-casual');

    const resultPromise = generateOutfitsLocally(inputFor(requestId, ['smart-casual']), db);
    await flush();
    dStructured.resolve(structuredOutput(['smart-casual']));
    await resultPromise;

    const [[call]] = createStructuredResponseMock.mock.calls;
    expect((call as { instructions: string }).instructions).not.toContain('STYLIST PERSONA');
  });
});

describe('regenerateTierLocally — progressive delivery (P1 decoupling)', () => {
  it('returns the regenerated tier Ready (pending sketch) before its illustration completes', async () => {
    const requestId = 'req-regen';
    // Seed the persisted row the regenerate reads back.
    const dSeed = deferred<StructuredResult>();
    structuredQueue.push(dSeed);
    sketchDeferredFor(requestId, 'smart-casual');
    const firstPromise = generateOutfitsLocally(inputFor(requestId, ['smart-casual']), db);
    await flush();
    dSeed.resolve(structuredOutput(['smart-casual']));
    await firstPromise;
    // The seed sketch is still in flight; a regenerate must not be
    // blocked by it, and the dedupe key differs (requestId:tier).
    expect(isOutfitGenerationInFlight(`${requestId}:smart-casual`)).toBe(false);

    const dRegenStructured = deferred<StructuredResult>();
    structuredQueue.push(dRegenStructured);
    const dRegenSketch = sketchDeferredFor(requestId, 'smart-casual');
    const regenPromise = regenerateTierLocally(requestId, 'smart-casual', db);
    await flush();
    // Single-tier regeneration returns { recommendation } (singular),
    // not the batch { recommendations } shape.
    dRegenStructured.resolve({ recommendations: [], recommendation: tierRec('smart-casual') as unknown as Record<string, unknown> });

    const regen = await regenPromise;
    const rec = regen.recommendations.find((r) => r.tier === 'smart-casual')!;
    expect(rec.variantIndex).toBe(1);
    expect(rec.sketchStatus).toBe('pending');
    expect(rec.sketchJobId).toBeTruthy();
    expect(getSketchJobState(rec.sketchJobId!)).not.toBe('ready');

    dRegenSketch.resolve({ imagePath: 'tier-sketch/regen.jpg', thumbnailPath: 'tier-sketch/regen-thumb.jpg', mimeType: 'image/jpeg' });
    await vi.waitFor(() => expect(getSketchJobState(rec.sketchJobId!)).toBe('ready'));
  });
});

describe('generateOutfitsLocally — wardrobe-constrained generation (C04)', () => {
  // Closet fixture: shirt/trousers/shoes are IN the Business wardrobe;
  // the blazer is in the closet but OUTSIDE it. The AI fixture names the
  // shirt and trousers; the shoes resolve via the first-valid-ID fallback
  // (the fixture names loafers, the closet holds Oxfords) — which must
  // still only ever draw from the scoped pool.
  const wardrobeCloset = [
    { id: 'shirt-1', title: 'White Oxford shirt', category: 'Dress Shirt', colorFamily: 'white', formality: 'Formal', material: 'cotton' },
    { id: 'trousers-1', title: 'Charcoal trousers', category: 'Trousers', colorFamily: 'charcoal', formality: 'Formal', material: 'wool' },
    { id: 'shoes-1', title: 'Black Oxford shoes', category: 'Shoes', colorFamily: 'black', formality: 'Formal', material: 'leather' },
    { id: 'blazer-1', title: 'Navy blazer', category: 'Blazer', colorFamily: 'navy', formality: 'Formal', material: 'wool' },
  ];

  // The closetOnly schema's recommendation carries per-role id picks, not
  // display names: keyPieceIds / shoeIds / accessoryIds. The shoe pick
  // below is deliberately INVALID (blazer-1 is neither footwear nor a
  // wardrobe member) so the test also proves the first-valid-ID fallback
  // draws only from the scoped pool — it must land on shoes-1, never on
  // the out-of-wardrobe blazer.
  function closetOnlyTierRec(tier: OutfitTierSlug) {
    return {
      ...tierRec(tier),
      keyPieceIds: ['shirt-1', 'trousers-1'],
      shoeIds: ['blazer-1'],
      accessoryIds: [],
    };
  }

  function closetOnlyStructuredOutput(tiers: OutfitTierSlug[]) {
    return { recommendations: tiers.map(closetOnlyTierRec) };
  }

  function wardrobeInput(requestId: string, overrides: Partial<GenerateOutfitsRequest> = {}): GenerateOutfitsRequest {
    return {
      requestId,
      anchorItems: [{ description: 'Navy blazer' }],
      anchorItemDescription: 'Navy blazer',
      photoPending: false,
      selectedTiers: ['business'],
      closetOnly: true,
      collectionId: 'wardrobe-1',
      ...overrides,
    };
  }

  it('resolves only in-wardrobe garments — the out-of-wardrobe blazer never appears', async () => {
    const requestId = 'req-wardrobe';
    getClosetItemsMock.mockResolvedValue(wardrobeCloset);
    const dStructured = deferred<StructuredResult>();
    structuredQueue.push(dStructured);
    const dSketch = sketchDeferredFor(requestId, 'business');

    const resultPromise = generateOutfitsLocally(wardrobeInput(requestId), db);
    await flush();
    dStructured.resolve(closetOnlyStructuredOutput(['business']));
    const result = await resultPromise;

    const rec = result.recommendations.find((r) => r.tier === 'business')!;
    expect(rec.closetItemIds).toBeDefined();
    expect(rec.closetItemIds!.length).toBeGreaterThan(0);
    expect(rec.closetItemIds).not.toContain('blazer-1');
    for (const id of rec.closetItemIds!) {
      expect(['shirt-1', 'trousers-1', 'shoes-1']).toContain(id);
    }
    // Provenance rides the persisted response input.
    expect(result.input.collectionId).toBe('wardrobe-1');
    expect(result.input.closetOnly).toBe(true);
    expect(result.input.anchorOutsideCollection).toBe(false);

    dSketch.resolve({ imagePath: 'tier-sketch/w.jpg', thumbnailPath: 'tier-sketch/w-thumb.jpg', mimeType: 'image/jpeg' });
    await flush();
  });

  it('an out-of-wardrobe closet anchor is allowed as an explicit exception and flagged', async () => {
    const requestId = 'req-wardrobe-anchor';
    getClosetItemsMock.mockResolvedValue(wardrobeCloset);
    const dStructured = deferred<StructuredResult>();
    structuredQueue.push(dStructured);
    const dSketch = sketchDeferredFor(requestId, 'business');

    const resultPromise = generateOutfitsLocally(
      wardrobeInput(requestId, {
        anchorItems: [{ description: 'Navy blazer' }],
        anchorClosetItemIds: ['blazer-1'],
      }),
      db,
    );
    await flush();
    dStructured.resolve(closetOnlyStructuredOutput(['business']));
    const result = await resultPromise;

    expect(result.input.anchorOutsideCollection).toBe(true);
    // Complements still come from inside the wardrobe only.
    const rec = result.recommendations.find((r) => r.tier === 'business')!;
    expect(rec.closetItemIds).not.toContain('blazer-1');

    dSketch.resolve({ imagePath: 'tier-sketch/w.jpg', thumbnailPath: 'tier-sketch/w-thumb.jpg', mimeType: 'image/jpeg' });
    await flush();
  });

  it('an in-wardrobe closet anchor is not flagged as an exception', async () => {
    const requestId = 'req-wardrobe-anchor-in';
    getClosetItemsMock.mockResolvedValue(wardrobeCloset);
    const dStructured = deferred<StructuredResult>();
    structuredQueue.push(dStructured);
    const dSketch = sketchDeferredFor(requestId, 'business');

    const resultPromise = generateOutfitsLocally(
      wardrobeInput(requestId, { anchorClosetItemIds: ['shirt-1'] }),
      db,
    );
    await flush();
    dStructured.resolve(closetOnlyStructuredOutput(['business']));
    const result = await resultPromise;
    expect(result.input.anchorOutsideCollection).toBe(false);

    dSketch.resolve({ imagePath: 'tier-sketch/w.jpg', thumbnailPath: 'tier-sketch/w-thumb.jpg', mimeType: 'image/jpeg' });
    await flush();
  });

  it('an empty wardrobe fails before any paid AI call — never silently widens to All my closet', async () => {
    const requestId = 'req-wardrobe-empty';
    getClosetItemsMock.mockResolvedValue(wardrobeCloset);
    getWardrobeCollectionItemIdsMock.mockResolvedValue(new Set<string>([]));

    await expect(generateOutfitsLocally(wardrobeInput(requestId), db)).rejects.toThrow(
      "This wardrobe can't support that outfit.",
    );
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
    expect(getClosetItemsMock).toHaveBeenCalled();
  });

  it('a wardrobe with no shoes fails the same way (required role missing)', async () => {
    const requestId = 'req-wardrobe-no-shoes';
    getClosetItemsMock.mockResolvedValue(wardrobeCloset);
    getWardrobeCollectionItemIdsMock.mockResolvedValue(new Set(['shirt-1', 'trousers-1']));

    await expect(generateOutfitsLocally(wardrobeInput(requestId), db)).rejects.toThrow(
      "This wardrobe can't support that outfit.",
    );
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });

  it('a deleted wardrobe fails honestly instead of generating from the wrong pool', async () => {
    const requestId = 'req-wardrobe-gone';
    getClosetItemsMock.mockResolvedValue(wardrobeCloset);
    getWardrobeCollectionByIdMock.mockResolvedValue(null);

    await expect(generateOutfitsLocally(wardrobeInput(requestId), db)).rejects.toThrow(
      'That wardrobe no longer exists.',
    );
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });

  it('collectionId without closetOnly still constrains (stale-route defence)', async () => {
    const requestId = 'req-wardrobe-stale-flag';
    getClosetItemsMock.mockResolvedValue(wardrobeCloset);
    const dStructured = deferred<StructuredResult>();
    structuredQueue.push(dStructured);
    const dSketch = sketchDeferredFor(requestId, 'business');

    const resultPromise = generateOutfitsLocally(
      wardrobeInput(requestId, { closetOnly: false }),
      db,
    );
    await flush();
    dStructured.resolve(closetOnlyStructuredOutput(['business']));
    const result = await resultPromise;

    expect(result.input.closetOnly).toBe(true);
    const rec = result.recommendations.find((r) => r.tier === 'business')!;
    expect(rec.closetItemIds).not.toContain('blazer-1');

    dSketch.resolve({ imagePath: 'tier-sketch/w.jpg', thumbnailPath: 'tier-sketch/w-thumb.jpg', mimeType: 'image/jpeg' });
    await flush();
  });
});

// Project Rotation Package 6 (Workstream A, enforcement point 1): the
// closet-only tier-generation branch availability-scopes its pool the
// same way Build-from-closet does.
describe('generateOutfitsLocally — closet-only availability enforcement (Project Rotation Package 6)', () => {
  const wardrobeClosetWithTwoShoes = [
    { id: 'shirt-1', title: 'White Oxford shirt', category: 'Dress Shirt', colorFamily: 'white', formality: 'Formal', material: 'cotton' },
    { id: 'trousers-1', title: 'Charcoal trousers', category: 'Trousers', colorFamily: 'charcoal', formality: 'Formal', material: 'wool' },
    { id: 'shoes-1', title: 'Black Oxford shoes', category: 'Shoes', colorFamily: 'black', formality: 'Formal', material: 'leather', availabilityStatus: 'at-cleaner', expectedAvailableAt: '2099-01-01' },
    { id: 'shoes-2', title: 'Brown Oxford shoes', category: 'Shoes', colorFamily: 'brown', formality: 'Formal', material: 'leather' },
    { id: 'blazer-1', title: 'Navy blazer', category: 'Blazer', colorFamily: 'navy', formality: 'Formal', material: 'wool' },
  ];

  function closetOnlyTierRec(tier: OutfitTierSlug) {
    return { ...tierRec(tier), keyPieceIds: ['shirt-1', 'trousers-1'], shoeIds: ['shoes-2'], accessoryIds: [] };
  }

  function wardrobeInput(requestId: string, overrides: Partial<GenerateOutfitsRequest> = {}): GenerateOutfitsRequest {
    return {
      requestId,
      anchorItems: [{ description: 'Navy blazer' }],
      anchorItemDescription: 'Navy blazer',
      photoPending: false,
      selectedTiers: ['business'],
      closetOnly: true,
      collectionId: 'wardrobe-1',
      ...overrides,
    };
  }

  it('an unavailable shoe is never resolved into the outfit, even though it is a wardrobe member', async () => {
    const requestId = 'req-wardrobe-availability';
    getClosetItemsMock.mockResolvedValue(wardrobeClosetWithTwoShoes);
    getWardrobeCollectionItemIdsMock.mockResolvedValue(new Set(['shirt-1', 'trousers-1', 'shoes-1', 'shoes-2']));
    const dStructured = deferred<StructuredResult>();
    structuredQueue.push(dStructured);
    const dSketch = sketchDeferredFor(requestId, 'business');

    const resultPromise = generateOutfitsLocally(wardrobeInput(requestId), db);
    await flush();
    dStructured.resolve({ recommendations: [closetOnlyTierRec('business')] });
    const result = await resultPromise;

    const rec = result.recommendations.find((r) => r.tier === 'business')!;
    expect(rec.closetItemIds).toContain('shoes-2');
    expect(rec.closetItemIds).not.toContain('shoes-1');

    dSketch.resolve({ imagePath: 'tier-sketch/w.jpg', thumbnailPath: 'tier-sketch/w-thumb.jpg', mimeType: 'image/jpeg' });
    await flush();
  });

  it('a wardrobe whose only shoe is unavailable fails with the availability-specific error, not the generic wardrobe-capacity one', async () => {
    const requestId = 'req-wardrobe-availability-insufficient';
    getClosetItemsMock.mockResolvedValue(wardrobeClosetWithTwoShoes);
    getWardrobeCollectionItemIdsMock.mockResolvedValue(new Set(['shirt-1', 'trousers-1', 'shoes-1'])); // shoes-2 not a member; shoes-1 is a member but unavailable
    await expect(generateOutfitsLocally(wardrobeInput(requestId), db)).rejects.toThrow(/currently unavailable to build/);
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });

  it('Package 7A.3: a mocked provider response that names the unavailable shoe anyway (never in its offered shortlist) is rejected, not silently honoured', async () => {
    const requestId = 'req-wardrobe-availability-hallucination';
    getClosetItemsMock.mockResolvedValue(wardrobeClosetWithTwoShoes);
    getWardrobeCollectionItemIdsMock.mockResolvedValue(new Set(['shirt-1', 'trousers-1', 'shoes-1', 'shoes-2']));
    const dStructured = deferred<StructuredResult>();
    structuredQueue.push(dStructured);
    const dSketch = sketchDeferredFor(requestId, 'business');

    const resultPromise = generateOutfitsLocally(wardrobeInput(requestId), db);
    await flush();
    // "Hallucinated" pick: the model names shoes-1, the unavailable shoe
    // that was never in its offered shortlist because point 1 already
    // excluded it from the scoped pool this request resolved against.
    dStructured.resolve({ recommendations: [{ ...tierRec('business'), keyPieceIds: ['shirt-1', 'trousers-1'], shoeIds: ['shoes-1'], accessoryIds: [] }] });
    const result = await resultPromise;

    const rec = result.recommendations.find((r) => r.tier === 'business')!;
    expect(rec.closetItemIds ?? []).not.toContain('shoes-1');

    dSketch.resolve({ imagePath: 'tier-sketch/w.jpg', thumbnailPath: 'tier-sketch/w-thumb.jpg', mimeType: 'image/jpeg' });
    await flush();
  });
});

// F7: a real, reported bug — a short-sleeve knit polo rendered over a
// long-sleeve turtleneck. The AI-anchor pipeline (Style a piece / Ask a
// Stylist / tier regeneration) has no structural slot concept at all, so
// this exercises the text-only fallback path of the shared compatibility
// module through the real generateOutfitsLocally entry point.
describe('generateOutfitsLocally — F7 torso-layer garment compatibility', () => {
  it('drops a conflicting keyPiece (competing neck treatment) rather than ship an incompatible look', async () => {
    const requestId = 'req-f7-neck-conflict';
    const dStructured = deferred<StructuredResult>();
    structuredQueue.push(dStructured);
    sketchDeferredFor(requestId, 'smart-casual');

    const resultPromise = generateOutfitsLocally(inputFor(requestId, ['smart-casual']), db);
    await flush();
    dStructured.resolve({
      recommendations: [
        {
          tier: 'smart-casual',
          title: 'Conflicted look',
          anchorItem: 'Olive knit polo sweater',
          keyPieces: [
            { display_name: 'Navy merino turtleneck', metadata: null },
            { display_name: 'Charcoal trousers', metadata: null },
          ],
          shoes: [{ display_name: 'Brown leather loafers', metadata: null }],
          accessories: [{ display_name: 'Leather belt', metadata: null }],
          fitNotes: ['True to size'],
          whyItWorks: 'A relaxed, layered look.',
          stylingDirection: 'Keep it relaxed.',
          detailNotes: ['Roll the sleeves'],
          primaryVibe: 'refined',
        },
      ],
    });

    const result = await resultPromise;
    const rec = result.recommendations.find((r) => r.tier === 'smart-casual')!;
    // The anchor (the user's explicit starting piece) is never dropped.
    expect(rec.anchorItem).toBe('Olive knit polo sweater');
    // The competing turtleneck is removed; the unrelated trousers stay.
    expect(rec.keyPieces.some((p) => p.display_name === 'Navy merino turtleneck')).toBe(false);
    expect(rec.keyPieces.some((p) => p.display_name === 'Charcoal trousers')).toBe(true);
    expect(rec.whyItWorks).toContain('Worn without');
  });

  it('leaves a compatible recommendation untouched', async () => {
    const requestId = 'req-f7-compatible';
    const dStructured = deferred<StructuredResult>();
    structuredQueue.push(dStructured);
    sketchDeferredFor(requestId, 'smart-casual');

    const resultPromise = generateOutfitsLocally(inputFor(requestId, ['smart-casual']), db);
    await flush();
    dStructured.resolve(structuredOutput(['smart-casual']));

    const result = await resultPromise;
    const rec = result.recommendations.find((r) => r.tier === 'smart-casual')!;
    expect(rec.keyPieces.map((p) => p.display_name)).toEqual(['White Oxford shirt', 'Charcoal trousers']);
    expect(rec.whyItWorks).toBe('Clean and simple.');
  });
});
