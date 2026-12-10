// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateLookInput } from '@/types/look-request';
import type { ClosetItem } from '@/types/closet';
import type { GenerateOutfitsResponse } from '@/types/api';

// ── P1 decoupling (Corrective Pass Phase 2, item 2.3b) ───────────────────────
//
// MultiLookResults against the decoupled service layer: the service call
// now returns as soon as a slot's recommendation is Ready (text +
// persistence), with its illustration running concurrently through the
// registry. These tests prove the UI layer of that contract — same
// module-boundary mocking pattern as
// MultiLookResults.characterization.test.tsx (see that file's header):
// leaf UI components are vi.fn captures so their exact PROPS are
// inspectable, and the real component's handler closures are exercised
// directly.
//
// What is asserted here (and only here):
// - the first card renders with a pending illustration placeholder while
//   its sketch job is still Queued/Generating (loader unmounts the
//   moment the first recommendation is Ready — no minimum duration);
// - recommendations arrive progressively (slot 1 renders while slot 2
//   is still Generating);
// - illustrations complete out of order and attach to the right card by
//   requestId, never array index;
// - partial recommendation failure, illustration failure without
//   recommendation loss, per-illustration retry via retryOutfitSketch
//   only (no new styling request);
// - cancellation preserves completed results and marks outstanding jobs
//   Cancelled;
// - unmount stops polling; remount reads the persisted result instead
//   of regenerating (no second paid request);
// - comparison eligibility still requires illustrations ready.

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => props.children ?? null,
  Pressable: (props: { children?: unknown }) => props.children ?? null,
}));

const routerPush = vi.fn();
const routerDismissTo = vi.fn();
const routerBack = vi.fn();
vi.mock('expo-router', () => ({ router: { push: routerPush, dismissTo: routerDismissTo, back: routerBack } }));

const LookResultCardMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/cards/look-result-card', () => ({ LookResultCard: (props: unknown) => LookResultCardMock(props as Record<string, unknown>) }));

vi.mock('@/components/closet/save-to-closet-modal', () => ({ SaveToClosetModal: () => null }));
vi.mock('@/components/ui/app-screen', () => ({ AppScreen: (props: { children?: unknown }) => props.children ?? null }));
vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => props.children ?? null }));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/error-state', () => ({ ErrorState: () => null }));
const LoadingStateMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/ui/loading-state', () => ({ LoadingState: (props: unknown) => LoadingStateMock(props as Record<string, unknown>), extendedFashionLoadingMessages: [] }));
// The full-screen gate renders the shared GenerationLoader (2.4
// integration) — the per-slot loader below still uses LoadingState.
const GenerationLoaderMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/ui/generation-loader', () => ({ GenerationLoader: (props: unknown) => GenerationLoaderMock(props as Record<string, unknown>) }));
const PrimaryButtonMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/ui/primary-button', () => ({ PrimaryButton: (props: unknown) => PrimaryButtonMock(props as Record<string, unknown>) }));
vi.mock('@/components/ui/screen-header', () => ({ ScreenHeader: () => null }));
vi.mock('@/components/second-opinion/stylist-chooser-modal', () => ({ StylistChooserModal: () => null }));

const WeekPickerModalMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/week/week-picker-modal', () => ({ WeekPickerModal: (props: unknown) => WeekPickerModalMock(props as Record<string, unknown>) }));

vi.mock('@/contexts/theme-context', () => ({ useTheme: () => ({ theme: { colors: { mutedText: '#000' } } }) }));
vi.mock('@/contexts/immersive-viewer-context', () => ({ useImmersiveViewer: () => ({ open: vi.fn() }) }));
vi.mock('@/hooks/use-trendiness', () => ({ useTrendiness: () => 50 }));
// C04: the results label resolves wardrobe names through the hook; stub
// it at the boundary — the DB-backed hook cannot load in this test env.
vi.mock('@/hooks/use-wardrobes', () => ({ useWardrobes: () => ({ wardrobes: [], getName: () => null }) }));

const showToast = vi.fn();
vi.mock('@/components/ui/toast-provider', () => ({ useToast: () => ({ showToast }) }));

const getItems = vi.fn();
vi.mock('@/services/closet', () => ({ closetService: { getItems: (...args: unknown[]) => getItems(...args) } }));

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

const recordTiming = vi.fn();
const persistTimings = vi.fn();
vi.mock('@/lib/generation-timing', () => ({
  record: (...args: unknown[]) => recordTiming(...args),
  persistTimings: (...args: unknown[]) => persistTimings(...args),
}));

vi.mock('@/lib/saved-outfits-storage', () => ({
  buildSavedOutfitId: (requestId: string, tier: string, gen: number) => `${requestId}:${tier}:${gen}`,
  loadSavedOutfits: vi.fn().mockResolvedValue([]),
  saveSavedOutfit: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/week-plan-storage', () => ({ assignOutfitToWeekDay: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/lib/recommendation-feedback-storage', () => ({
  loadRecommendationFeedback: vi.fn().mockResolvedValue([]),
  saveRecommendationFeedback: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/analytics', () => ({ trackSaveOutfit: vi.fn(), trackAddToWeek: vi.fn() }));
vi.mock('@/lib/crashlytics', () => ({ recordError: vi.fn(), log: vi.fn() }));

const { MultiLookResults } = await import('@/app/results/MultiLookResults');

// ── Fixtures ─────────────────────────────────────────────────────────────────

function piece(display_name: string, category: 'Shirt' | 'Trousers' | 'Sneakers', color: string): { display_name: string; metadata: { category: typeof category; color: string; formality: 'Smart Casual' } } {
  return { display_name, metadata: { category, color, formality: 'Smart Casual' } };
}

type RecOverrides = Partial<GenerateOutfitsResponse['recommendations'][number]>;

function makeRecommendation(requestId: string, overrides: RecOverrides = {}) {
  return {
    tier: 'casual' as const,
    title: `Look for ${requestId}`,
    anchorItem: 'chore jacket',
    keyPieces: [piece('Crisp white shirt', 'Shirt', 'white')],
    shoes: [piece('Clean white sneakers', 'Sneakers', 'white')],
    accessories: [],
    fitNotes: [],
    whyItWorks: 'It works.',
    stylingDirection: 'Keep it clean.',
    detailNotes: [],
    sketchStatus: 'pending' as const,
    sketchImageUrl: null,
    sketchJobId: `job-${requestId}`,
    ...overrides,
  };
}

function makeResponse(requestId: string, overrides: RecOverrides = {}): GenerateOutfitsResponse {
  return {
    requestId,
    status: 'completed',
    generatedAt: '2026-01-01T00:00:00Z',
    input: BASE_INPUT,
    recommendations: [makeRecommendation(requestId, overrides)],
  };
}

const BASE_INPUT: CreateLookInput = {
  selectedTiers: ['casual'],
  anchorItemDescription: 'olive chore jacket',
  anchorItems: [{ id: 'anchor-primary', description: 'olive chore jacket', image: null, uploadedImage: null }],
} as unknown as CreateLookInput;

function renderScreen(variantRequestIds: string[] = []) {
  return render(
    <MultiLookResults
      primaryRequestId="req-primary"
      variantRequestIds={variantRequestIds}
      parsedInput={BASE_INPUT}
      addAnchorToCloset={false}
    />,
  );
}

async function lastCallFor(mock: ReturnType<typeof vi.fn>, requestId: string): Promise<Record<string, unknown>> {
  const calls = mock.mock.calls as [Record<string, unknown>][];
  for (let i = calls.length - 1; i >= 0; i -= 1) {
    const props = calls[i]![0];
    if ((props as { recommendation?: { title?: string } }).recommendation?.title === `Look for ${requestId}`) return props;
  }
  throw new Error(`no LookResultCard render captured for ${requestId}`);
}

function lastButtonWithLabel(label: string) {
  const calls = PrimaryButtonMock.mock.calls as [Record<string, unknown>][];
  for (let i = calls.length - 1; i >= 0; i -= 1) {
    if (calls[i]![0].label === label) return calls[i]![0] as { onPress: () => void; disabled?: boolean };
  }
  throw new Error(`no PrimaryButton with label "${label}"`);
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.clearAllMocks();
  getItems.mockResolvedValue({ success: true, data: { items: [] as ClosetItem[] } });
  // Fresh submit: no persisted result — generation runs for every slot.
  getOutfitResult.mockResolvedValue({ success: false, data: null });
  // A pending sketch's registry job is alive.
  getOutfitSketch.mockResolvedValue({ success: true, data: { sketchStatus: 'pending', sketchImageUrl: null } });
  retryOutfitSketch.mockImplementation(async (requestId: string) => ({
    success: true,
    data: { jobId: `job-${requestId}`, sketchStatus: 'pending' },
  }));
  cancelOutfitSketches.mockImplementation(async (requestId: string) => ({
    success: true,
    data: { cancelledJobIds: [`job-${requestId}`] },
  }));
  // Default: every slot's recommendation lands with its illustration
  // still pending — the decoupled shape.
  generateOutfits.mockImplementation(async (req: { requestId: string }) =>
    ({ success: true, data: makeResponse(req.requestId) }),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// ── 1. Recommendation ready before illustration ready ───────────────────────

describe('MultiLookResults — decoupling: first recommendation', () => {
  it('the first card renders with the pending illustration placeholder while its sketch is still Queued/Generating — the loader unmounts the moment the recommendation is Ready', async () => {
    const variantGate = deferred<{ success: boolean; data: GenerateOutfitsResponse | null }>();
    generateOutfits.mockImplementation(async (req: { requestId: string }) => {
      if (req.requestId === 'req-variant') return variantGate.promise;
      return { success: true, data: makeResponse(req.requestId) };
    });
    renderScreen(['req-variant']);

    // The full-screen gate shows real counts while slot 0 generates —
    // the shared GenerationLoader now carries the heading + status
    // (2.4 integration); the per-slot LoadingState below is untouched.
    expect(GenerationLoaderMock.mock.calls[0]![0]).toMatchObject({
      heading: 'Creating your looks.',
      status: 'Creating look 1 of 2.',
    });

    const primaryProps = await waitFor(() => lastCallFor(LookResultCardMock, 'req-primary'));
    const primaryRec = primaryProps.recommendation as { sketchStatus?: string; sketchJobId?: string; title?: string };
    expect(primaryRec.title).toBe('Look for req-primary');
    expect(primaryRec.sketchStatus).toBe('pending');
    expect(primaryRec.sketchJobId).toBe('job-req-primary');
    // The in-canvas pending composition carries the P1 copy.
    expect(primaryProps.pendingTitle).toBe('Illustrating your look.');
    // The recommendation is inspectable/savable before its illustration.
    expect(typeof primaryProps.onSave).toBe('function');
    // Slot 2's text has not even started returning yet — but slot 1 is
    // already on screen (no loader, no wait for the illustration).
    expect(generateOutfits).toHaveBeenCalledTimes(2);
    expect(lastButtonWithLabel('Stop generating')).toBeDefined();

    // First-recommendation timing: state-set AND first paint recorded,
    // with no minimum duration — the loader unmounts mid-quotation by
    // construction (the gate is purely state-driven; nothing here waits
    // on a timer).
    expect(recordTiming).toHaveBeenCalledWith(
      'recommendation-ready',
      expect.objectContaining({ requestId: 'req-primary', detail: { point: 'ui-state-set', source: 'generated' } }),
    );
    expect(recordTiming).toHaveBeenCalledWith(
      'recommendation-ready',
      expect.objectContaining({ requestId: 'req-primary', detail: { point: 'ui-first-paint' } }),
    );

    // Releasing slot 2 renders it too — the first card was never blocked
    // behind it.
    await act(async () => {
      variantGate.resolve({ success: true, data: makeResponse('req-variant') });
    });
    await waitFor(() => lastCallFor(LookResultCardMock, 'req-variant'));
  });

  it('multiple recommendations arrive progressively: slot 1 renders while slot 2 is still Generating, with real-count progress wording', async () => {
    const variantGate = deferred<{ success: boolean; data: GenerateOutfitsResponse | null }>();
    generateOutfits.mockImplementation(async (req: { requestId: string }) => {
      if (req.requestId === 'req-variant') return variantGate.promise;
      return { success: true, data: makeResponse(req.requestId) };
    });
    renderScreen(['req-variant']);

    await waitFor(() => lastCallFor(LookResultCardMock, 'req-primary'));
    expect(document.body.textContent).toContain('1 of 2 looks ready · 1 illustration remaining');

    // Slot 2's own loading row names the look actually generating.
    const loadingLabels = LoadingStateMock.mock.calls.map((c) => (c[0] as { label: string }).label);
    expect(loadingLabels).toContain('Creating look 2 of 2.');

    await act(async () => {
      variantGate.resolve({ success: true, data: makeResponse('req-variant') });
    });
    const variantProps = await waitFor(() => lastCallFor(LookResultCardMock, 'req-variant'));
    expect((variantProps.recommendation as { sketchStatus?: string }).sketchStatus).toBe('pending');
  });
});

// ── 2. Out-of-order illustration completion ─────────────────────────────────

describe('MultiLookResults — decoupling: illustration polling', () => {
  // Same fake-timer discipline as the characterization polling tests:
  // waitFor hangs under fake timers, so vi.waitFor is used instead.
  async function untilPendingCard(requestId: string) {
    return vi.waitFor(async () => {
      const p = await lastCallFor(LookResultCardMock, requestId);
      const rec = p.recommendation as { sketchStatus?: string };
      if (rec?.sketchStatus !== 'pending') throw new Error('not yet pending');
      return p;
    });
  }

  it('out-of-order completion: slot 2’s illustration lands before slot 1’s, and each attaches to the right card by requestId', async () => {
    vi.useFakeTimers();
    renderScreen(['req-variant']);
    await untilPendingCard('req-primary');
    await untilPendingCard('req-variant');

    const sketchState: Record<string, 'pending' | 'ready'> = { 'req-primary': 'pending', 'req-variant': 'pending' };
    getOutfitResult.mockImplementation(async (requestId: string) =>
      ({
        success: true,
        data: makeResponse(requestId, {
          sketchStatus: sketchState[requestId]!,
          sketchImageUrl: sketchState[requestId] === 'ready' ? `https://example.test/${requestId}.png` : null,
        }),
      }),
    );

    // Slot 2 completes first.
    sketchState['req-variant'] = 'ready';
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    const variant = await lastCallFor(LookResultCardMock, 'req-variant');
    expect((variant.recommendation as { sketchImageUrl?: string }).sketchImageUrl).toBe('https://example.test/req-variant.png');
    expect((variant.recommendation as { sketchStatus?: string }).sketchStatus).toBe('ready');
    // Slot 1 is untouched by its sibling's completion — still pending,
    // no sibling URL anywhere near it.
    const primary = await lastCallFor(LookResultCardMock, 'req-primary');
    expect((primary.recommendation as { sketchStatus?: string }).sketchStatus).toBe('pending');
    expect((primary.recommendation as { sketchImageUrl?: string | null }).sketchImageUrl).toBeNull();

    // Slot 1 completes on the next tick, into its own card.
    sketchState['req-primary'] = 'ready';
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    const primaryReady = await lastCallFor(LookResultCardMock, 'req-primary');
    expect((primaryReady.recommendation as { sketchImageUrl?: string }).sketchImageUrl).toBe('https://example.test/req-primary.png');
  });

  it('polling stops when every illustration is terminal (no further poll requests after the last one completes)', async () => {
    vi.useFakeTimers();
    renderScreen();
    await untilPendingCard('req-primary');

    getOutfitResult.mockResolvedValue({ success: true, data: makeResponse('req-primary', { sketchStatus: 'ready', sketchImageUrl: 'https://example.test/req-primary.png' }) });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    const callsAfterCompletion = getOutfitResult.mock.calls.length;
    // The mount's short-circuit read is call #1; at least one poll tick ran.
    expect(callsAfterCompletion).toBeGreaterThan(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20000);
    });
    expect(getOutfitResult.mock.calls.length).toBe(callsAfterCompletion);
    expect(recordTiming).toHaveBeenCalledWith(
      'generation-complete',
      expect.objectContaining({ requestId: 'req-primary', outcome: 'completed' }),
    );
    expect(persistTimings).toHaveBeenCalledWith('req-primary');
  });
});

// ── 3. Partial failures + per-illustration retry ───────────────────────────

describe('MultiLookResults — decoupling: partial failure and retry', () => {
  it('partial recommendation failure: one slot fails; its sibling renders with a per-slot Try again', async () => {
    generateOutfits.mockImplementation(async (req: { requestId: string }) => {
      if (req.requestId === 'req-variant') {
        return { success: false, data: null, error: { code: 'OPENAI_TIMEOUT', message: 'The AI provider timed out.' } };
      }
      return { success: true, data: makeResponse(req.requestId) };
    });
    renderScreen(['req-variant']);

    await waitFor(() => lastCallFor(LookResultCardMock, 'req-primary'));
    expect(document.body.textContent).toContain('The request took too long. Try again.');
    expect(lastButtonWithLabel('Try again')).toBeDefined();

    // The per-slot retry re-runs exactly that look — one paid call,
    // carrying the successful sibling's summary so it stays distinct.
    generateOutfits.mockImplementation(async (req: { requestId: string }) =>
      ({ success: true, data: makeResponse(req.requestId) }),
    );
    const callsBefore = generateOutfits.mock.calls.length;
    await act(async () => {
      lastButtonWithLabel('Try again').onPress();
    });
    await waitFor(() => lastCallFor(LookResultCardMock, 'req-variant'));
    expect(generateOutfits.mock.calls.length).toBe(callsBefore + 1);
    const retryReq = generateOutfits.mock.calls.at(-1)![0] as { requestId: string; variantContext?: { previousVariations: unknown[] } };
    expect(retryReq.requestId).toBe('req-variant');
    expect(retryReq.variantContext?.previousVariations).toHaveLength(1);
  });

  it('illustration failure without recommendation loss: failed sketch panel + Retry sketch; the recommendation stays intact and the retry calls retryOutfitSketch only', async () => {
    vi.useFakeTimers();
    renderScreen(['req-variant']);
    await vi.waitFor(async () => {
      const p = await lastCallFor(LookResultCardMock, 'req-primary');
      if ((p.recommendation as { sketchStatus?: string }).sketchStatus !== 'pending') throw new Error('not yet pending');
      return p;
    });
    await vi.waitFor(async () => {
      const p = await lastCallFor(LookResultCardMock, 'req-variant');
      if ((p.recommendation as { sketchStatus?: string }).sketchStatus !== 'pending') throw new Error('not yet pending');
      return p;
    });

    getOutfitResult.mockImplementation(async (requestId: string) => {
      if (requestId !== 'req-primary') return { success: true, data: makeResponse(requestId) };
      return {
        success: true,
        data: makeResponse('req-primary', { sketchStatus: 'failed', sketchErrorMessage: 'The sketch could not be generated.' }),
      };
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });

    const primary = await lastCallFor(LookResultCardMock, 'req-primary');
    const rec = primary.recommendation as { title?: string; sketchStatus?: string; sketchErrorMessage?: string };
    expect(rec.title).toBe('Look for req-primary');
    expect(rec.sketchStatus).toBe('failed');
    expect(rec.sketchErrorMessage).toBe('The sketch could not be generated.');
    expect(typeof primary.onRetrySketch).toBe('function');
    // The sibling is untouched by the failure.
    const variant = await lastCallFor(LookResultCardMock, 'req-variant');
    expect((variant.recommendation as { sketchStatus?: string }).sketchStatus).toBe('pending');
    expect(variant.onRetrySketch).toBeUndefined();

    const generateCallsBefore = generateOutfits.mock.calls.length;
    await act(async () => {
      (primary.onRetrySketch as () => void)();
    });
    expect(retryOutfitSketch).toHaveBeenCalledTimes(1);
    expect(retryOutfitSketch).toHaveBeenCalledWith('req-primary', 'casual');
    expect(generateOutfits.mock.calls.length).toBe(generateCallsBefore);
    // The retried card returns to its pending composition (poll resumes).
    const retried = await lastCallFor(LookResultCardMock, 'req-primary');
    expect((retried.recommendation as { sketchStatus?: string }).sketchStatus).toBe('pending');
    expect(recordTiming).toHaveBeenCalledWith(
      'illustration-initiated',
      expect.objectContaining({ requestId: 'req-primary', slotIndex: 0 }),
    );
  });

  it('independent retries: retrying one failed illustration leaves the other failed, and fires no styling request', async () => {
    vi.useFakeTimers();
    renderScreen(['req-variant']);
    await vi.waitFor(async () => {
      const p = await lastCallFor(LookResultCardMock, 'req-primary');
      if ((p.recommendation as { sketchStatus?: string }).sketchStatus !== 'pending') throw new Error('not yet pending');
      return p;
    });
    await vi.waitFor(async () => {
      const p = await lastCallFor(LookResultCardMock, 'req-variant');
      if ((p.recommendation as { sketchStatus?: string }).sketchStatus !== 'pending') throw new Error('not yet pending');
      return p;
    });

    getOutfitResult.mockImplementation(async (requestId: string) =>
      ({ success: true, data: makeResponse(requestId, { sketchStatus: 'failed', sketchErrorMessage: 'The sketch could not be generated.' }) }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });

    const primary = await lastCallFor(LookResultCardMock, 'req-primary');
    const generateCallsBefore = generateOutfits.mock.calls.length;
    await act(async () => {
      (primary.onRetrySketch as () => void)();
    });
    expect(retryOutfitSketch).toHaveBeenCalledTimes(1);
    expect(retryOutfitSketch).toHaveBeenCalledWith('req-primary', 'casual');
    expect(generateOutfits.mock.calls.length).toBe(generateCallsBefore);

    const variant = await lastCallFor(LookResultCardMock, 'req-variant');
    expect((variant.recommendation as { sketchStatus?: string }).sketchStatus).toBe('failed');
    expect(typeof variant.onRetrySketch).toBe('function');
  });
});

// ── 4. Cancellation ─────────────────────────────────────────────────────────

describe('MultiLookResults — decoupling: cancellation', () => {
  it('cancel during generation preserves completed results; outstanding jobs are marked Cancelled', async () => {
    const variantGate = deferred<{ success: boolean; data: GenerateOutfitsResponse | null }>();
    generateOutfits.mockImplementation(async (req: { requestId: string }) => {
      if (req.requestId === 'req-variant') return variantGate.promise;
      return { success: true, data: makeResponse(req.requestId) };
    });
    renderScreen(['req-variant']);
    await waitFor(() => lastCallFor(LookResultCardMock, 'req-primary'));

    await act(async () => {
      lastButtonWithLabel('Stop generating').onPress();
    });

    // Only the outstanding sketch job is cancelled — never a new
    // styling request, never a touch to the completed look.
    expect(cancelOutfitSketches).toHaveBeenCalledWith('req-primary');
    expect(cancelOutfitSketches).not.toHaveBeenCalledWith('req-variant');
    expect(showToast).toHaveBeenCalledWith('Stopped generating the remaining looks.');

    const primary = await lastCallFor(LookResultCardMock, 'req-primary');
    const rec = primary.recommendation as { title?: string; sketchStatus?: string; sketchErrorMessage?: string };
    expect(rec.title).toBe('Look for req-primary');
    expect(rec.sketchStatus).toBe('failed');
    expect(rec.sketchErrorMessage).toBe('Illustration cancelled.');
    // The cancelled illustration is retryable, exactly like a failed one.
    expect(typeof primary.onRetrySketch).toBe('function');
    expect(recordTiming).toHaveBeenCalledWith(
      'illustration-complete',
      expect.objectContaining({ requestId: 'req-primary', outcome: 'cancelled' }),
    );

    // The still-generating slot was cancelled before its recommendation
    // arrived — it says so (not a failure), with its own Try again.
    expect(document.body.textContent).toContain('This look was cancelled.');
    expect(lastButtonWithLabel('Try again')).toBeDefined();

    // A late result for the cancelled slot is dropped, not applied.
    await act(async () => {
      variantGate.resolve({ success: true, data: makeResponse('req-variant') });
    });
    await act(async () => {
      await Promise.resolve();
    });
    await expect(lastCallFor(LookResultCardMock, 'req-variant')).rejects.toThrow();
  });

  it('cancel before any recommendation leaves the screen', async () => {
    const primaryGate = deferred<{ success: boolean; data: GenerateOutfitsResponse | null }>();
    generateOutfits.mockImplementation(async () => primaryGate.promise);
    renderScreen();
    // The gate's own Cancel (nothing to preserve yet).
    await act(async () => {
      lastButtonWithLabel('Cancel generation').onPress();
    });
    expect(routerBack).toHaveBeenCalled();
    expect(cancelOutfitSketches).not.toHaveBeenCalled();
  });
});

// ── 5. Navigation away / revisit / duplicate prevention ────────────────────

describe('MultiLookResults — decoupling: revisit and duplicates', () => {
  it('unmount stops polling; remount reads the persisted result instead of regenerating (no second paid request)', async () => {
    vi.useFakeTimers();
    const { unmount } = renderScreen(['req-variant']);
    await vi.waitFor(async () => {
      const p = await lastCallFor(LookResultCardMock, 'req-primary');
      if ((p.recommendation as { sketchStatus?: string }).sketchStatus !== 'pending') throw new Error('not yet pending');
      return p;
    });
    await vi.waitFor(async () => {
      const p = await lastCallFor(LookResultCardMock, 'req-variant');
      if ((p.recommendation as { sketchStatus?: string }).sketchStatus !== 'pending') throw new Error('not yet pending');
      return p;
    });

    const generateCallsAfterFirstMount = generateOutfits.mock.calls.length;
    expect(generateCallsAfterFirstMount).toBe(2);

    // Polling runs while sketches are pending…
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    const pollCallsBeforeUnmount = getOutfitResult.mock.calls.length;
    expect(pollCallsBeforeUnmount).toBeGreaterThan(1);

    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20000);
    });
    expect(getOutfitResult.mock.calls.length).toBe(pollCallsBeforeUnmount);

    // …and on return the persisted result is adopted, not regenerated.
    getOutfitResult.mockImplementation(async (requestId: string) =>
      ({ success: true, data: makeResponse(requestId, { sketchStatus: 'ready', sketchImageUrl: `https://example.test/${requestId}.png` }) }),
    );
    renderScreen(['req-variant']);
    await vi.waitFor(async () => {
      const p = await lastCallFor(LookResultCardMock, 'req-primary');
      if ((p.recommendation as { sketchStatus?: string }).sketchStatus !== 'ready') throw new Error('not yet ready');
      return p;
    });
    await vi.waitFor(async () => {
      const p = await lastCallFor(LookResultCardMock, 'req-variant');
      if ((p.recommendation as { sketchStatus?: string }).sketchStatus !== 'ready') throw new Error('not yet ready');
      return p;
    });
    expect(generateOutfits.mock.calls.length).toBe(generateCallsAfterFirstMount);
    const primary = await lastCallFor(LookResultCardMock, 'req-primary');
    expect((primary.recommendation as { sketchImageUrl?: string }).sketchImageUrl).toBe('https://example.test/req-primary.png');
  });

  it('an orphaned sketch (registry entry gone after a restart) surfaces retry instead of spinning forever', async () => {
    // Revisit: the persisted rows carry pending sketches, but the
    // session-lived registry has no job for them anymore.
    getOutfitResult.mockImplementation(async (requestId: string) =>
      ({ success: true, data: makeResponse(requestId) }),
    );
    getOutfitSketch.mockResolvedValue({
      success: false,
      data: null,
      error: { code: 'NOT_FOUND', message: 'Sketch job not found.' },
    });
    renderScreen();

    const props = await waitFor(async () => {
      const p = await lastCallFor(LookResultCardMock, 'req-primary');
      if ((p.recommendation as { sketchStatus?: string }).sketchStatus !== 'failed') throw new Error('not yet failed');
      return p;
    });
    const rec = props.recommendation as { sketchStatus?: string; sketchErrorMessage?: string };
    expect(rec.sketchStatus).toBe('failed');
    expect(rec.sketchErrorMessage).toBe('Illustration interrupted. Retry to generate it.');
    expect(typeof props.onRetrySketch).toBe('function');
    // No regeneration was triggered by the revisit.
    expect(generateOutfits).not.toHaveBeenCalled();

    await act(async () => {
      (props.onRetrySketch as () => void)();
    });
    expect(retryOutfitSketch).toHaveBeenCalledWith('req-primary', 'casual');
  });
});

// ── 6. Comparison eligibility ───────────────────────────────────────────────

describe('MultiLookResults — decoupling: comparison eligibility', () => {
  it('a look with a pending illustration is inspectable/savable but NOT comparable', async () => {
    generateOutfits.mockImplementation(async (req: { requestId: string }) =>
      ({ success: true, data: makeResponse(req.requestId, req.requestId === 'req-variant' ? { sketchStatus: 'ready', sketchImageUrl: 'https://example.test/variant.png' } : {}) }),
    );
    renderScreen(['req-variant']);

    const primaryProps = await waitFor(() => lastCallFor(LookResultCardMock, 'req-primary'));
    // Inspectable and savable before the illustration is ready.
    expect((primaryProps.recommendation as { title?: string }).title).toBe('Look for req-primary');
    expect(typeof primaryProps.onSave).toBe('function');
    // But not comparable: the entry stays disabled until 2
    // illustrations are ready, with a real-count caption.
    const entry = lastButtonWithLabel('Compare looks');
    expect(entry.disabled).toBe(true);
    expect(document.body.textContent).toContain('1 of 2 illustrations ready.');
  });
});
