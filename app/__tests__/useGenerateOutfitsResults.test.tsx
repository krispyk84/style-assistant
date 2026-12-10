// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// WP5: Build from closet — the generation hook classifies failures (never
// renders raw service text), never fires a second paid request from a
// double-invoked load/variations call, and surfaces a variations failure
// as a toast with a targeted retry instead of swallowing it.

const routeParams: Record<string, string> = { formality: 'smart-casual', count: '5' };
vi.mock('expo-router', () => ({
  useLocalSearchParams: () => routeParams,
}));

const showToast = vi.fn();
vi.mock('@/components/ui/toast-provider', () => ({ useToast: () => ({ showToast }) }));

vi.mock('@/lib/app-settings-storage', () => ({
  loadAppSettings: vi.fn(async () => ({ trendiness: 50, fragranceVariety: 50 })),
}));

vi.mock('@/lib/weather-storage', () => ({
  loadWeatherContext: vi.fn(async () => null),
}));

vi.mock('@/lib/closet-outfit-storage', () => ({
  loadSavedClosetOutfits: vi.fn(async () => []),
  saveClosetOutfitToFavourites: vi.fn(async () => undefined),
  assignClosetOutfitToWeekDay: vi.fn(async () => undefined),
}));

const generateOutfits = vi.fn();
const generateOutfitVariations = vi.fn();
const getItemSketch = vi.fn();
const setOutfitFeedback = vi.fn();
const updateOutfitAccessories = vi.fn();
vi.mock('@/services/closet', () => ({
  closetService: {
    generateOutfits: (...args: unknown[]) => generateOutfits(...args),
    generateOutfitVariations: (...args: unknown[]) => generateOutfitVariations(...args),
    getItemSketch: (...args: unknown[]) => getItemSketch(...args),
    setOutfitFeedback: (...args: unknown[]) => setOutfitFeedback(...args),
    updateOutfitAccessories: (...args: unknown[]) => updateOutfitAccessories(...args),
  },
}));

const recordTiming = vi.fn();
const persistTimings = vi.fn();
vi.mock('@/lib/generation-timing', () => ({
  record: (...args: unknown[]) => recordTiming(...args),
  persistTimings: (...args: unknown[]) => persistTimings(...args),
}));
// C04: the results label resolves wardrobe names through the hook; stub
// it at the boundary — the DB-backed hook cannot load in this test env.
vi.mock('@/hooks/use-wardrobes', () => ({
  useWardrobes: () => ({
    wardrobes: [],
    getName: (id: string | null | undefined) => (id === 'w-1' ? 'Business wardrobe' : null),
  }),
}));

const { useGenerateOutfitsResults } = await import('../useGenerateOutfitsResults');
import type { ClosetGeneratedOutfit } from '@/types/api';

function makeOutfit(id: string): ClosetGeneratedOutfit {
  return {
    id,
    title: `Outfit ${id}`,
    whyItWorks: 'It works.',
    items: [
      { id: 'item-top-1', title: 'White shirt' },
      { id: 'item-bottom-1', title: 'Navy chinos' },
    ] as unknown as ClosetGeneratedOutfit['items'],
    framework: { tiers: [] } as unknown as ClosetGeneratedOutfit['framework'],
    feedbackId: `feedback-${id}`,
    feedback: null,
    sketchJobId: `job-${id}`,
    sketchStatus: 'ready',
    sketchImageUrl: null,
  };
}

const SUCCESS = { success: true as const, data: { outfits: [makeOutfit('outfit-1')] }, error: null };

beforeEach(() => {
  vi.clearAllMocks();
  delete routeParams.collectionId;
  generateOutfits.mockResolvedValue(SUCCESS);
  generateOutfitVariations.mockResolvedValue({ success: true, data: { outfits: [makeOutfit('variant-1')] }, error: null });
});

describe('useGenerateOutfitsResults (WP5)', () => {
  it('a generation failure is classified — never the raw service message', async () => {
    generateOutfits.mockResolvedValue({
      success: false,
      data: null,
      error: { code: 'OPENAI_TIMEOUT', message: 'The AI provider timed out.' },
    });
    const { result } = renderHook(() => useGenerateOutfitsResults());
    await waitFor(() => expect(result.current.stage).toBe('error'));
    expect(result.current.error?.kind).toBe('timeout');
    expect(result.current.error?.title).toBe('The AI provider timed out');
  });

  it('a zero-resolvable failure keeps our own message verbatim', async () => {
    const message = "Couldn't assemble an outfit from your closet. Try a different formality, or add more tops, bottoms, or layers.";
    generateOutfits.mockResolvedValue({
      success: false,
      data: null,
      error: { code: 'CLOSET_OUTFITS_INVALID', message },
    });
    const { result } = renderHook(() => useGenerateOutfitsResults());
    await waitFor(() => expect(result.current.stage).toBe('error'));
    expect(result.current.error?.kind).toBe('zero-resolvable');
    expect(result.current.error?.message).toBe(message);
  });

  it('two concurrent loadOutfits calls fire exactly one paid generation', async () => {
    const { result } = renderHook(() => useGenerateOutfitsResults());
    await waitFor(() => expect(result.current.stage).toBe('outfits'));
    expect(generateOutfits).toHaveBeenCalledTimes(1);

    generateOutfits.mockClear();
    await act(async () => {
      await Promise.all([result.current.loadOutfits(), result.current.loadOutfits()]);
    });
    expect(generateOutfits).toHaveBeenCalledTimes(1);
    expect(result.current.stage).toBe('outfits');
  });

  it('two concurrent selectOutfit calls fire exactly one paid variations request', async () => {
    const { result } = renderHook(() => useGenerateOutfitsResults());
    await waitFor(() => expect(result.current.stage).toBe('outfits'));
    const outfit = result.current.outfits[0]!;

    generateOutfitVariations.mockClear();
    await act(async () => {
      await Promise.all([
        result.current.selectOutfit(outfit, ['item-top-1']),
        result.current.selectOutfit(outfit, ['item-top-1']),
      ]);
    });
    expect(generateOutfitVariations).toHaveBeenCalledTimes(1);
    expect(result.current.stage).toBe('variations');
  });

  it('a variations failure toasts with a Retry action that re-runs exactly that outfit', async () => {
    generateOutfitVariations
      .mockResolvedValueOnce({
        success: false,
        data: null,
        error: { code: 'OPENAI_UNAVAILABLE', message: 'The AI provider is currently unavailable.' },
      })
      .mockResolvedValueOnce({ success: true, data: { outfits: [makeOutfit('variant-1')] }, error: null });
    const { result } = renderHook(() => useGenerateOutfitsResults());
    await waitFor(() => expect(result.current.stage).toBe('outfits'));
    const outfit = result.current.outfits[0]!;

    await act(async () => {
      await result.current.selectOutfit(outfit, ['item-top-1']);
    });

    // Back on the valid outfits — the failure is a toast, not a dead screen.
    expect(result.current.stage).toBe('outfits');
    expect(result.current.outfits).toHaveLength(1);
    expect(showToast).toHaveBeenCalledWith(
      'Check your connection — or your OpenAI API key in Settings — and try again.',
      'error',
      expect.objectContaining({ label: 'Retry' }),
    );

    const retry = (showToast.mock.calls[0]![2] as { onPress: () => void }).onPress;
    await act(async () => {
      retry();
    });
    await waitFor(() => expect(result.current.stage).toBe('variations'));
    expect(generateOutfitVariations).toHaveBeenCalledTimes(2);
    expect(result.current.variations).toHaveLength(1);
  });
});

// ── P1 decoupling (Corrective Pass Phase 2, item 2.3b) ───────────────────────
//
// Build from closet against the decoupled service layer: the single
// structured call already returns as soon as the batch text is ready
// (that behaviour is NOT split here); the N illustrations resolve
// independently through the 4s getItemSketch poll. These tests pin the
// per-outfit illustration axis, truthful progress wording, cancel
// preserving completed outfits, and retry-after-cancel resuming the
// poll — all with fake timers, so this describe owns its own timer
// setup and leaves the real-timer tests above undisturbed.

describe('useGenerateOutfitsResults — decoupling: progressive illustrations', () => {
  const sketchStates = new Map<string, { sketchStatus: 'pending' | 'ready' | 'failed'; sketchImageUrl: string | null }>();

  function pendingBatch() {
    return {
      success: true as const,
      data: {
        outfits: [
          { ...makeOutfit('outfit-1'), sketchStatus: 'pending' as const },
          { ...makeOutfit('outfit-2'), sketchStatus: 'pending' as const },
        ],
      },
      error: null,
    };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    sketchStates.set('job-outfit-1', { sketchStatus: 'pending', sketchImageUrl: null });
    sketchStates.set('job-outfit-2', { sketchStatus: 'pending', sketchImageUrl: null });
    generateOutfits.mockResolvedValue(pendingBatch());
    getItemSketch.mockImplementation(async (jobId: string) => ({
      success: true,
      data: sketchStates.get(jobId) ?? { sketchStatus: 'pending', sketchImageUrl: null },
    }));
    updateOutfitAccessories.mockResolvedValue({
      success: true,
      data: {
        outfit: { ...makeOutfit('outfit-2'), sketchStatus: 'pending' as const, sketchJobId: 'job-outfit-2-retry' },
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('the batch text returns with pending sketches — stage leaves loading immediately, with truthful progress wording', async () => {
    const { result } = renderHook(() => useGenerateOutfitsResults());
    await vi.waitFor(() => expect(result.current.stage).toBe('outfits'));

    expect(result.current.outfits).toHaveLength(2);
    expect(result.current.outfits.map((o) => o.sketchStatus)).toEqual(['pending', 'pending']);
    expect(result.current.readyCount).toBe(0);
    expect(result.current.isGeneratingMore).toBe(true);
    const runId = result.current.runId;
    expect(recordTiming).toHaveBeenCalledWith('request-submitted', { requestId: runId });
    expect(recordTiming).toHaveBeenCalledWith(
      'recommendation-ready',
      expect.objectContaining({ requestId: runId, detail: { point: 'ui-state-set', count: 2 } }),
    );
  });

  it('illustrations complete out of order by jobId; each swaps into its own outfit without disturbing the other', async () => {
    const { result } = renderHook(() => useGenerateOutfitsResults());
    await vi.waitFor(() => expect(result.current.stage).toBe('outfits'));

    // Outfit 2's illustration lands first.
    sketchStates.set('job-outfit-2', { sketchStatus: 'ready', sketchImageUrl: 'https://example.test/outfit-2.png' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(result.current.outfits[0]?.sketchStatus).toBe('pending');
    expect(result.current.outfits[1]?.sketchStatus).toBe('ready');
    expect(result.current.outfits[1]?.sketchImageUrl).toBe('https://example.test/outfit-2.png');
    expect(result.current.readyCount).toBe(1);
    expect(result.current.isGeneratingMore).toBe(true);
    expect(recordTiming).toHaveBeenCalledWith(
      'illustration-complete',
      expect.objectContaining({ requestId: result.current.runId, detail: { outfitId: 'outfit-2' }, outcome: 'ready' }),
    );

    // Then outfit 1's lands; the poll stops and completion records.
    sketchStates.set('job-outfit-1', { sketchStatus: 'ready', sketchImageUrl: 'https://example.test/outfit-1.png' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(result.current.outfits.map((o) => o.sketchStatus)).toEqual(['ready', 'ready']);
    expect(result.current.readyCount).toBe(2);
    expect(result.current.isGeneratingMore).toBe(false);
    expect(recordTiming).toHaveBeenCalledWith(
      'generation-complete',
      expect.objectContaining({ requestId: result.current.runId, outcome: 'completed' }),
    );
    expect(persistTimings).toHaveBeenCalledWith(result.current.runId);

    const callsAfterDone = getItemSketch.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(12000);
    });
    expect(getItemSketch.mock.calls.length).toBe(callsAfterDone);
  });

  it('cancel preserves completed outfits, marks pending ones failed with retry available, and stops the poll', async () => {
    generateOutfits.mockResolvedValue({
      success: true,
      data: {
        outfits: [
          { ...makeOutfit('outfit-1'), sketchStatus: 'ready' as const, sketchImageUrl: 'https://example.test/outfit-1.png' },
          { ...makeOutfit('outfit-2'), sketchStatus: 'pending' as const },
        ],
      },
      error: null,
    });
    const { result } = renderHook(() => useGenerateOutfitsResults());
    await vi.waitFor(() => expect(result.current.stage).toBe('outfits'));
    expect(result.current.readyCount).toBe(1);

    act(() => {
      result.current.cancelRemainingGeneration();
    });
    expect(result.current.isCancelled).toBe(true);
    expect(result.current.outfits[0]?.sketchStatus).toBe('ready');
    expect(result.current.outfits[0]?.sketchImageUrl).toBe('https://example.test/outfit-1.png');
    expect(result.current.outfits[1]?.sketchStatus).toBe('failed');
    expect(result.current.readyCount).toBe(1);
    expect(result.current.isGeneratingMore).toBe(false);
    expect(showToast).toHaveBeenCalledWith('Stopped generating the remaining looks.');
    // The completed outfit is untouched; the failed one surfaces the
    // existing per-outfit retry (handleRetrySketch) instead of spinning.
    expect(typeof result.current.handleRetrySketch).toBe('function');
    expect(recordTiming).toHaveBeenCalledWith(
      'generation-complete',
      expect.objectContaining({ requestId: result.current.runId, outcome: 'partial' }),
    );

    const callsAtCancel = getItemSketch.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(12000);
    });
    expect(getItemSketch.mock.calls.length).toBe(callsAtCancel);
  });

  it('retry after cancel re-runs only that outfit’s illustration, makes it pending again, and the poll picks its ready sketch up', async () => {
    generateOutfits.mockResolvedValue({
      success: true,
      data: {
        outfits: [
          { ...makeOutfit('outfit-1'), sketchStatus: 'ready' as const, sketchImageUrl: 'https://example.test/outfit-1.png' },
          { ...makeOutfit('outfit-2'), sketchStatus: 'pending' as const },
        ],
      },
      error: null,
    });
    sketchStates.set('job-outfit-2-retry', { sketchStatus: 'ready', sketchImageUrl: 'https://example.test/outfit-2-retry.png' });
    const { result } = renderHook(() => useGenerateOutfitsResults());
    await vi.waitFor(() => expect(result.current.stage).toBe('outfits'));

    act(() => {
      result.current.cancelRemainingGeneration();
    });
    expect(result.current.outfits[1]?.sketchStatus).toBe('failed');

    await act(async () => {
      result.current.handleRetrySketch(result.current.outfits[1]!);
    });
    await vi.waitFor(() => expect(result.current.outfits[1]?.sketchStatus).toBe('pending'));
    expect(updateOutfitAccessories).toHaveBeenCalledTimes(1);
    // No new styling request — the retry only regenerates the sketch.
    expect(generateOutfits).toHaveBeenCalledTimes(1);
    expect(generateOutfitVariations).not.toHaveBeenCalled();
    expect(result.current.outfits[1]?.sketchJobId).toBe('job-outfit-2-retry');
    expect(result.current.readyCount).toBe(1);
    expect(result.current.isGeneratingMore).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(result.current.outfits[1]?.sketchStatus).toBe('ready');
    expect(result.current.outfits[1]?.sketchImageUrl).toBe('https://example.test/outfit-2-retry.png');
    expect(result.current.readyCount).toBe(2);
    expect(result.current.isGeneratingMore).toBe(false);
  });
});

// ── Wardrobe scope (C04 Commit 9) ────────────────────────────────────────────
// The route collectionId must reach both service calls — a variation that
// silently widened back to the whole closet would break the scope the user
// chose in the modal. The results label derives from the same id.

describe('useGenerateOutfitsResults — wardrobe scope (C04)', () => {
  it('passes the route collectionId to generateOutfits and labels the results From the wardrobe', async () => {
    routeParams.collectionId = 'w-1';
    const { result } = renderHook(() => useGenerateOutfitsResults());
    await waitFor(() => expect(result.current.stage).toBe('outfits'));
    expect(generateOutfits).toHaveBeenCalledWith(
      expect.objectContaining({ collectionId: 'w-1' }),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(result.current.resultMetadataTags).toEqual(['From Business wardrobe']);
  });

  it('passes the same collectionId to variations — a variation never widens to the whole closet', async () => {
    routeParams.collectionId = 'w-1';
    const { result } = renderHook(() => useGenerateOutfitsResults());
    await waitFor(() => expect(result.current.stage).toBe('outfits'));
    const outfit = result.current.outfits[0]!;
    await act(async () => {
      await result.current.selectOutfit(outfit, ['item-top-1']);
    });
    expect(generateOutfitVariations).toHaveBeenCalledWith(
      expect.objectContaining({ collectionId: 'w-1' }),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('without a collectionId the service calls carry null and there is no label', async () => {
    const { result } = renderHook(() => useGenerateOutfitsResults());
    await waitFor(() => expect(result.current.stage).toBe('outfits'));
    expect(generateOutfits).toHaveBeenCalledWith(
      expect.objectContaining({ collectionId: null }),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(result.current.resultMetadataTags).toEqual([]);
  });
});

// ── Real cancel (GEN_CONSOLIDATION) ──────────────────────────────────────────
// Build from closet used to have a Cancel that only navigated back — the
// in-flight styling call and sketch jobs kept running (and billing) in
// the background. handleCancelGeneration now aborts the AbortController
// threaded into the service, so no new sketch job starts and in-flight
// ones are cancelled in the registry; the hook discards a late result.

describe('useGenerateOutfitsResults — real cancel (GEN_CONSOLIDATION)', () => {
  it('handleCancelGeneration aborts the in-flight generation and a late result is discarded', async () => {
    let resolveGeneration: (value: typeof SUCCESS) => void;
    const pending = new Promise<typeof SUCCESS>((resolve) => {
      resolveGeneration = resolve;
    });
    generateOutfits.mockReturnValue(pending);
    const { result } = renderHook(() => useGenerateOutfitsResults());
    await waitFor(() => expect(generateOutfits).toHaveBeenCalledTimes(1));
    const signal = generateOutfits.mock.calls[0]?.[1]?.signal as AbortSignal | undefined;
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal?.aborted).toBe(false);

    act(() => {
      result.current.handleCancelGeneration();
    });
    expect(signal?.aborted).toBe(true);
    expect(result.current.isCancelled).toBe(true);

    // The already-submitted call completes late — its result must not surface.
    await act(async () => {
      resolveGeneration!(SUCCESS);
      await pending;
    });
    expect(result.current.stage).toBe('loading');
    expect(result.current.outfits).toHaveLength(0);
  });

  it('loadOutfits and selectOutfit pass an AbortSignal to the service', async () => {
    const { result } = renderHook(() => useGenerateOutfitsResults());
    await waitFor(() => expect(result.current.stage).toBe('outfits'));
    expect(generateOutfits).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    const outfit = result.current.outfits[0]!;
    await act(async () => {
      await result.current.selectOutfit(outfit, ['item-top-1']);
    });
    expect(generateOutfitVariations).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });
});
