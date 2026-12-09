// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// P1 decoupling (Corrective Pass Phase 2, item 2.3b) — useResultsData.
//
// The multi-tier single-response hook against the decoupled service
// layer: tiers fire sequentially for TEXT, but each tier's card must
// appear as soon as its call returns (recommendation Ready, illustration
// pending), with the illustration axis tracked per tier independently.
// Same renderHook pattern as useResultsData.error-handling.test.ts, plus
// a generation-timing mock (that file does not need one — this one
// asserts the UI timing records).

vi.mock('expo-router', () => ({ router: { back: vi.fn() } }));
vi.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: vi.fn(async () => undefined),
  deactivateKeepAwake: vi.fn(),
}));

const generateOutfits = vi.fn();
const getOutfitResult = vi.fn();
const getOutfitSketch = vi.fn();
const retryOutfitSketch = vi.fn();
const cancelOutfitSketches = vi.fn();
vi.mock('@/services/outfits', () => ({
  outfitsService: {
    generateOutfits: (...args: unknown[]) => generateOutfits(...args),
    getOutfitResult: (...args: unknown[]) => getOutfitResult(...args),
    getOutfitSketch: (...args: unknown[]) => getOutfitSketch(...args),
    retryOutfitSketch: (...args: unknown[]) => retryOutfitSketch(...args),
    cancelOutfitSketches: (...args: unknown[]) => cancelOutfitSketches(...args),
  },
}));

const parseLookInput = vi.fn();
vi.mock('@/lib/look-route', () => ({ parseLookInput: (...args: unknown[]) => parseLookInput(...args) }));

vi.mock('@/lib/analytics', () => ({ trackCreateLookCompleted: vi.fn(), trackCreateLookFailed: vi.fn() }));
vi.mock('@/lib/crashlytics', () => ({ recordError: vi.fn(), log: vi.fn() }));
vi.mock('@/hooks/use-trendiness', () => ({ useTrendiness: () => 50 }));
vi.mock('@/hooks/use-fragrance-variety', () => ({ useFragranceVariety: () => 50 }));

const recordTiming = vi.fn();
const persistTimings = vi.fn();
vi.mock('@/lib/generation-timing', () => ({
  record: (...args: unknown[]) => recordTiming(...args),
  persistTimings: (...args: unknown[]) => persistTimings(...args),
}));

const { useResultsData } = await import('../useResultsData');
import type { GenerateOutfitsResponse } from '@/types/api';
import type { CreateLookInput } from '@/types/look-request';

// Two tiers, in canonical order (LOOK_TIER_OPTIONS is business,
// smart-casual, casual): 'business' generates first, 'casual' second.
const INPUT = { selectedTiers: ['business', 'casual'], weatherContext: null } as unknown as CreateLookInput;

type RecOverrides = Partial<GenerateOutfitsResponse['recommendations'][number]>;

function makeRec(tier: 'business' | 'casual', overrides: RecOverrides = {}) {
  return {
    tier,
    title: `Look ${tier}`,
    sketchStatus: 'pending' as const,
    sketchImageUrl: null,
    sketchJobId: `job-${tier}`,
    ...overrides,
  };
}

function makeResponse(requestId: string, recs: ReturnType<typeof makeRec>[]): GenerateOutfitsResponse {
  return {
    requestId,
    status: 'completed',
    generatedAt: '2026-01-01T00:00:00Z',
    input: INPUT,
    recommendations: recs,
  } as unknown as GenerateOutfitsResponse;
}

/** One-tier generation response for the tier the service was asked to generate. */
function tierResponse(requestId: string, tier: 'business' | 'casual', overrides: RecOverrides = {}) {
  return { success: true, data: makeResponse(requestId, [makeRec(tier, overrides)]) };
}

const STABLE_PARAMS = { requestId: 'req-1' } as unknown as Parameters<typeof useResultsData>[0];

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.clearAllMocks();
  parseLookInput.mockReturnValue(INPUT);
  // Fresh request — no persisted result, so generation runs for every tier.
  getOutfitResult.mockResolvedValue({ success: false, data: null });
  // A pending sketch's registry job is alive (orphan check is a no-op).
  getOutfitSketch.mockResolvedValue({ success: true, data: { sketchStatus: 'pending', sketchImageUrl: null } });
  retryOutfitSketch.mockImplementation(async (requestId: string, tier: string) => ({
    success: true,
    data: { jobId: `job-${tier}`, sketchStatus: 'pending' },
  }));
  cancelOutfitSketches.mockImplementation(async (requestId: string) => ({
    success: true,
    data: { cancelledJobIds: [`job-${requestId}`] },
  }));
  generateOutfits.mockImplementation(async (req: { requestId: string; generateOnlyTier: string }) =>
    tierResponse(req.requestId, req.generateOnlyTier as 'business' | 'casual'),
  );
});

describe('useResultsData — decoupling: progressive tiers', () => {
  it('the first tier renders as soon as its call returns (pending sketch) while tier 2 still generates', async () => {
    const casualGate = deferred<{ success: boolean; data: GenerateOutfitsResponse | null }>();
    generateOutfits.mockImplementation(async (req: { requestId: string; generateOnlyTier: string }) => {
      if (req.generateOnlyTier === 'casual') return casualGate.promise;
      return tierResponse(req.requestId, 'business');
    });
    const { result } = renderHook(() => useResultsData(STABLE_PARAMS));

    await waitFor(() => expect(result.current.response).not.toBeNull());
    expect(result.current.isLoading).toBe(false);
    expect(result.current.response?.recommendations.map((r) => r.tier)).toEqual(['business']);
    // The recommendation axis is Ready; the illustration axis is queued.
    expect(result.current.tierSketchStates.business).toBe('queued');
    expect(result.current.tierSketchJobIds.business).toBe('job-business');
    expect(result.current.loadingTiers).toEqual(['casual']);
    // pendingSketchTiers covers landed recommendations only — 'casual'
    // has no recommendation yet, so it is tracked by loadingTiers.
    expect(result.current.pendingSketchTiers).toEqual(['business']);
    expect(recordTiming).toHaveBeenCalledWith(
      'recommendation-ready',
      expect.objectContaining({ requestId: 'req-1', tier: 'business', detail: { point: 'ui-state-set', source: 'generated' } }),
    );

    // Tier 2 lands later; tier 1 is untouched.
    await act(async () => {
      casualGate.resolve(tierResponse('req-1', 'casual'));
    });
    await waitFor(() => expect(result.current.loadingTiers).toEqual([]));
    expect(result.current.response?.recommendations.map((r) => r.tier)).toEqual(['business', 'casual']);
    expect(result.current.tierSketchStates).toEqual({ business: 'queued', casual: 'queued' });
    expect(recordTiming).toHaveBeenCalledWith(
      'recommendation-ready',
      expect.objectContaining({ requestId: 'req-1', tier: 'casual', detail: { point: 'ui-state-set', source: 'generated' } }),
    );
  });

  it('a poll tick applies sketch-ready per tier without clobbering a regenerating tier or dropping a tier the tick has not seen', async () => {
    const { result } = renderHook(() => useResultsData(STABLE_PARAMS));
    await waitFor(() => expect(result.current.loadingTiers).toEqual([]));

    // 'casual' is mid-regeneration: the tick's casual row must not win.
    act(() => {
      result.current.setRegeneratingTiers(['casual']);
    });
    const pollData = makeResponse('req-1', [
      makeRec('business', { sketchStatus: 'ready', sketchImageUrl: 'https://example.test/business.png' }),
      makeRec('casual', { title: 'Look casual (stale poll copy)' }),
    ]);
    act(() => {
      result.current.applyPollResult(pollData);
    });
    const recs = result.current.response?.recommendations ?? [];
    expect(recs.find((r) => r.tier === 'business')?.sketchStatus).toBe('ready');
    expect(recs.find((r) => r.tier === 'business')?.sketchImageUrl).toBe('https://example.test/business.png');
    expect(recs.find((r) => r.tier === 'casual')?.title).toBe('Look casual');
    expect(result.current.tierSketchStates.business).toBe('ready');
    expect(result.current.tierSketchStates.casual).toBe('queued');
    expect(result.current.pendingSketchTiers).toEqual(['casual']);

    // A tick that predates a just-finished tier never removes it.
    act(() => {
      result.current.setRegeneratingTiers([]);
      result.current.applyPollResult(makeResponse('req-1', [makeRec('business', { sketchStatus: 'ready', sketchImageUrl: 'https://example.test/business.png' })]));
    });
    expect(result.current.response?.recommendations.map((r) => r.tier)).toEqual(['business', 'casual']);
  });

  it('an illustration failure marks only that tier failed and records the terminal transition', async () => {
    const { result } = renderHook(() => useResultsData(STABLE_PARAMS));
    await waitFor(() => expect(result.current.loadingTiers).toEqual([]));

    act(() => {
      result.current.applyPollResult(
        makeResponse('req-1', [
          makeRec('business', { sketchStatus: 'failed', sketchErrorMessage: 'The sketch could not be generated.' }),
          makeRec('casual'),
        ]),
      );
    });
    expect(result.current.tierSketchStates.business).toBe('failed');
    expect(result.current.tierSketchStates.casual).toBe('queued');
    const business = result.current.response?.recommendations.find((r) => r.tier === 'business');
    expect(business?.sketchStatus).toBe('failed');
    expect(business?.sketchErrorMessage).toBe('The sketch could not be generated.');
    // The recommendation is intact; only its illustration failed.
    expect(business?.title).toBe('Look business');
    expect(result.current.pendingSketchTiers).toEqual(['casual']);
    expect(recordTiming).toHaveBeenCalledWith(
      'illustration-complete',
      expect.objectContaining({ requestId: 'req-1', tier: 'business', outcome: 'failed' }),
    );
  });

  it('handleRetrySketch retries only the failed illustration and returns it to pending — no new styling request', async () => {
    const { result } = renderHook(() => useResultsData(STABLE_PARAMS));
    await waitFor(() => expect(result.current.loadingTiers).toEqual([]));
    act(() => {
      result.current.applyPollResult(
        makeResponse('req-1', [makeRec('business', { sketchStatus: 'failed' }), makeRec('casual')]),
      );
    });
    expect(generateOutfits).toHaveBeenCalledTimes(2);

    let ok = false;
    await act(async () => {
      ok = await result.current.handleRetrySketch('business');
    });
    expect(ok).toBe(true);
    expect(retryOutfitSketch).toHaveBeenCalledTimes(1);
    expect(retryOutfitSketch).toHaveBeenCalledWith('req-1', 'business');
    expect(generateOutfits).toHaveBeenCalledTimes(2);
    expect(result.current.tierSketchStates.business).toBe('queued');
    expect(result.current.tierSketchStates.casual).toBe('queued');
    expect(result.current.response?.recommendations.find((r) => r.tier === 'business')?.sketchStatus).toBe('pending');
    expect(recordTiming).toHaveBeenCalledWith(
      'illustration-initiated',
      expect.objectContaining({ requestId: 'req-1', tier: 'business' }),
    );

    // A retry for a non-failed tier is refused.
    await act(async () => {
      ok = await result.current.handleRetrySketch('casual');
    });
    expect(ok).toBe(false);
    expect(retryOutfitSketch).toHaveBeenCalledTimes(1);
  });

  it('cancel aborts the outstanding tier, calls cancelOutfitSketches, leaves the screen, and keeps the completed tier', async () => {
    const casualGate = deferred<{ success: boolean; data: GenerateOutfitsResponse | null }>();
    generateOutfits.mockImplementation(async (req: { requestId: string; generateOnlyTier: string }) => {
      if (req.generateOnlyTier === 'casual') return casualGate.promise;
      return tierResponse(req.requestId, 'business');
    });
    const { result } = renderHook(() => useResultsData(STABLE_PARAMS));
    await waitFor(() => expect(result.current.response).not.toBeNull());

    act(() => {
      result.current.handleCancelGeneration();
    });
    expect(cancelOutfitSketches).toHaveBeenCalledWith('req-1');
    const { router } = await import('expo-router');
    expect(router.back).toHaveBeenCalled();

    // A late-resolving casual generation is dropped — the abort wins.
    await act(async () => {
      casualGate.resolve(tierResponse('req-1', 'casual'));
    });
    expect(result.current.response?.recommendations.map((r) => r.tier)).toEqual(['business']);
  });
});

describe('useResultsData — decoupling: revisit and duplicates', () => {
  it('reopening adopts persisted tiers instead of regenerating (no second paid request)', async () => {
    getOutfitResult.mockResolvedValue({
      success: true,
      data: makeResponse('req-1', [
        makeRec('business', { sketchStatus: 'ready', sketchImageUrl: 'https://example.test/business.png' }),
        makeRec('casual', { sketchStatus: 'ready', sketchImageUrl: 'https://example.test/casual.png' }),
      ]),
    });
    const { result } = renderHook(() => useResultsData(STABLE_PARAMS));

    await waitFor(() => expect(result.current.response).not.toBeNull());
    expect(generateOutfits).not.toHaveBeenCalled();
    expect(result.current.response?.recommendations.map((r) => r.tier)).toEqual(['business', 'casual']);
    expect(result.current.tierSketchStates).toEqual({ business: 'ready', casual: 'ready' });
    expect(result.current.pendingSketchTiers).toEqual([]);
    expect(recordTiming).toHaveBeenCalledWith(
      'recommendation-ready',
      expect.objectContaining({ requestId: 'req-1', tier: 'business', detail: { point: 'ui-state-set', source: 'persisted' } }),
    );
    expect(recordTiming).toHaveBeenCalledWith(
      'recommendation-ready',
      expect.objectContaining({ requestId: 'req-1', tier: 'casual', detail: { point: 'ui-state-set', source: 'persisted' } }),
    );
    // All tiers terminal on both axes: final completion recorded once.
    expect(recordTiming).toHaveBeenCalledWith(
      'generation-complete',
      expect.objectContaining({ requestId: 'req-1', outcome: 'completed' }),
    );
    expect(persistTimings).toHaveBeenCalledWith('req-1');
  });

  it('request-submitted records exactly once for a two-tier fresh submit', async () => {
    const { result } = renderHook(() => useResultsData(STABLE_PARAMS));
    await waitFor(() => expect(result.current.loadingTiers).toEqual([]));
    const submitted = recordTiming.mock.calls.filter((c) => c[0] === 'request-submitted');
    expect(submitted).toHaveLength(1);
    expect(submitted[0]).toEqual(['request-submitted', { requestId: 'req-1' }]);
  });

  it('an orphaned sketch (NOT_FOUND) surfaces as failed with the retry message instead of spinning forever', async () => {
    getOutfitResult.mockResolvedValue({
      success: true,
      data: makeResponse('req-1', [makeRec('business'), makeRec('casual', { sketchStatus: 'ready', sketchImageUrl: 'https://example.test/casual.png' })]),
    });
    getOutfitSketch.mockImplementation(async (jobId: string) => {
      if (jobId === 'job-business') {
        return { success: false, data: null, error: { code: 'NOT_FOUND', message: 'Sketch job not found.' } };
      }
      return { success: true, data: { sketchStatus: 'ready', sketchImageUrl: 'https://example.test/casual.png' } };
    });
    const { result } = renderHook(() => useResultsData(STABLE_PARAMS));

    await waitFor(() => expect(result.current.tierSketchStates.business).toBe('failed'));
    const business = result.current.response?.recommendations.find((r) => r.tier === 'business');
    expect(business?.sketchStatus).toBe('failed');
    expect(business?.sketchErrorMessage).toBe('Illustration interrupted. Retry to generate it.');
    // The ready sibling is untouched; no regeneration was triggered.
    expect(result.current.tierSketchStates.casual).toBe('ready');
    expect(generateOutfits).not.toHaveBeenCalled();

    let ok = false;
    await act(async () => {
      ok = await result.current.handleRetrySketch('business');
    });
    expect(ok).toBe(true);
    expect(retryOutfitSketch).toHaveBeenCalledWith('req-1', 'business');
  });
});
