// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// WP5: Style-a-piece results — the fetch failure is classified (never the
// raw service message) and a double-invoked retry cannot start a second
// paid generation for the same request.

vi.mock('expo-router', () => ({ router: { back: vi.fn() } }));
vi.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: vi.fn(async () => undefined),
  deactivateKeepAwake: vi.fn(),
}));

const generateOutfits = vi.fn();
const getOutfitResult = vi.fn();
vi.mock('@/services/outfits', () => ({
  outfitsService: {
    generateOutfits: (...args: unknown[]) => generateOutfits(...args),
    getOutfitResult: (...args: unknown[]) => getOutfitResult(...args),
  },
}));

const parseLookInput = vi.fn();
vi.mock('@/lib/look-route', () => ({ parseLookInput: (...args: unknown[]) => parseLookInput(...args) }));

vi.mock('@/lib/analytics', () => ({ trackCreateLookCompleted: vi.fn(), trackCreateLookFailed: vi.fn() }));
vi.mock('@/lib/crashlytics', () => ({ recordError: vi.fn(), log: vi.fn() }));
vi.mock('@/hooks/use-trendiness', () => ({ useTrendiness: () => 50 }));
vi.mock('@/hooks/use-fragrance-variety', () => ({ useFragranceVariety: () => 50 }));

const { useResultsData } = await import('../useResultsData');
import type { GenerateOutfitsResponse } from '@/types/api';
import type { CreateLookInput } from '@/types/look-request';

const INPUT = { selectedTiers: ['casual'], weatherContext: null } as unknown as CreateLookInput;

function makeResponse(requestId: string): GenerateOutfitsResponse {
  return {
    requestId,
    recommendations: [{ tier: 'casual', sketchStatus: 'ready' }],
    input: INPUT,
  } as unknown as GenerateOutfitsResponse;
}

const STABLE_PARAMS = { requestId: 'req-1' } as unknown as Parameters<typeof useResultsData>[0];

beforeEach(() => {
  vi.clearAllMocks();
  parseLookInput.mockReturnValue(INPUT);
  generateOutfits.mockImplementation(async (req: { requestId: string }) => ({
    success: true,
    data: makeResponse(req.requestId),
  }));
  // Fresh request — no persisted result exists yet, so the fetch
  // short-circuit does not trigger and generation runs. (The
  // persisted-result adoption path has its own coverage in
  // useResultsData.decoupling.test.ts.)
  getOutfitResult.mockResolvedValue({ success: false, data: null });
});

describe('useResultsData (WP5)', () => {
  it('a first-tier generation failure is classified, never the raw service message', async () => {
    generateOutfits.mockResolvedValue({
      success: false,
      data: null,
      error: { code: 'OPENAI_TIMEOUT', message: 'The AI provider timed out.' },
    });
    const { result } = renderHook(() => useResultsData(STABLE_PARAMS));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.response).toBeNull();
    expect(result.current.errorFailure?.kind).toBe('timeout');
    expect(result.current.errorFailure?.title).toBe('The AI provider timed out');
    expect(result.current.errorMessage).toBe('The request took too long. Try again.');
  });

  it('a historical-result load failure is classified too', async () => {
    parseLookInput.mockReturnValue(null);
    getOutfitResult.mockResolvedValue({
      success: false,
      data: null,
      error: { code: 'OPENAI_UNAVAILABLE', message: 'The AI provider is currently unavailable.' },
    });
    const { result } = renderHook(() => useResultsData(STABLE_PARAMS));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.errorFailure?.kind).toBe('unavailable');
    expect(result.current.errorMessage).toBe(
      'Check your connection — or your OpenAI API key in Settings — and try again.',
    );
  });

  it('a missing request id classifies as not-found', async () => {
    const { result } = renderHook(() =>
      useResultsData({ requestId: '' } as unknown as Parameters<typeof useResultsData>[0]),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.errorFailure?.kind).toBe('not-found');
    expect(result.current.errorMessage).toBe("This result couldn't be found. It may have been deleted.");
  });

  it('two concurrent retries fire exactly one paid generation', async () => {
    const { result } = renderHook(() => useResultsData(STABLE_PARAMS));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(generateOutfits).toHaveBeenCalledTimes(1);

    generateOutfits.mockClear();
    await act(async () => {
      result.current.handleRetry();
      result.current.handleRetry();
    });
    expect(generateOutfits).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.response?.requestId).toBe('req-1');
  });
});
