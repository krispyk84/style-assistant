// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// WP5: Build from closet — the generation hook classifies failures (never
// renders raw service text), never fires a second paid request from a
// double-invoked load/variations call, and surfaces a variations failure
// as a toast with a targeted retry instead of swallowing it.

vi.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ formality: 'smart-casual', count: '5' }),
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
