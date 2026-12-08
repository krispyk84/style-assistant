// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// WP4: the unified destination's data hook loads the WP1b analysis and the
// Wardrobe Score result together, keeps the three operations distinct in
// cost (open/recalculate never touch the AI; only refreshInsights does),
// and degrades honestly below the ≥10 gate instead of erroring out.

// The hook imports the gate-message constant from the analysis service,
// whose openAiClient chain pulls React Native transitively — mock it the
// same way lib/closet-ai/__tests__/closet-analysis-service.test.ts does.
vi.mock('@/lib/ai/api-key-store', () => ({ getOpenAiApiKey: vi.fn(async () => 'sk-test') }));
vi.mock('@/lib/ai/model-config', () => ({
  resolveModelConfig: vi.fn(async () => ({
    textModel: 'gpt-4o-mini',
    outfitSketchModel: 'gpt-image-2.6-sunburst',
    outfitSketchQuality: 'high',
    garmentSketchModel: 'gpt-image-2.6-flare',
    garmentSketchQuality: 'medium',
    imageModelFallbacks: [],
  })),
}));

const analyseClosetMock = vi.fn();
const getScoreMock = vi.fn();
vi.mock('@/services/closet', () => ({ closetService: { analyseCloset: analyseClosetMock } }));
vi.mock('@/services/wardrobe-score', () => ({ wardrobeScoreService: { getScore: getScoreMock } }));

const { useWardrobeIntelligence } = await import('../useWardrobeIntelligence');
const { CLOSET_ANALYSIS_INSUFFICIENT_ITEMS_MESSAGE } = await import(
  '@/lib/closet-ai/closet-analysis-service'
);

function mockAnalysis() {
  return {
    total_score: 82,
    summary: 'Your wardrobe scores 82/100 — a strong result.',
    sub_scores: { formality_range: 6, color_versatility: 7, seasonal_coverage: 10, layering_options: 8, occasion_coverage: 6 },
    deficient_category: 'Wool scarf',
    excess_category: '',
    vittorio: null,
    alessandra: null,
    delta: { direction: 'same', points: 0, previous_score: 82, summary: 'Your score is unchanged.' },
    closet_hash: 'abcdef0123456789abcdef01',
    interpretationStale: false,
    interpretationUpdatedAt: null,
    composition: {
      itemCount: 12,
      eligibleItemCount: 10,
      categoryCounts: { Shirt: 2 },
      colorFamilyCounts: { navy: 3 },
      seasonCounts: { spring: 7, summer: 7, autumn: 7, winter: 7, unclassified: 0 },
      formalityCounts: { casual: 4, smartCasual: 2, business: 6, formal: 0 },
      layering: { secondaryTop: 1, thermalLayer: 2, outerwear: 1, totalItems: 4 },
      mostAnchored: [],
      leastUsed: [],
    },
    previous_sub_scores: null,
    methodology_version: 'deterministic-1.0.0',
    previous_methodology_version: null,
  };
}

function mockScore() {
  return {
    compositeScore: 82,
    scoreBand: 'Strong',
    scoreBandDescription: 'A well-rounded wardrobe.',
    dimensions: {
      essentialsCoverage: {
        score: 80, tier1Coverage: 90, tier2Coverage: 80, tier3Coverage: 60,
        tier1MatchRate: 0.9, tier2MatchRate: 0.8, tier3MatchRate: 0.6,
        matchedCount: 27, totalEssentials: 34, matches: [],
        missingTier1: [], missingTier2: [], missingTier3: ['Wool scarf'],
        gapCallouts: [], strengthHighlights: ['Essentials coverage is strong.'],
      },
      versatilityFunctionality: {
        score: 78,
        occasionSpread: { score: 80, casualCount: 4, smartCasualCount: 2, businessCount: 6, formalCount: 0, missingOccasions: ['Formal'], weakOccasions: [] },
        colorDistribution: { score: 70, uniqueColorFamilies: 5, neutralCount: 6, accentCount: 4 },
        categoryGaps: { score: 80, presentCategories: ['Tops', 'Bottoms'], missingCategories: [], gapCallouts: [] },
        mixAndMatch: { score: 82, estimatedCombinations: 24, topCount: 6, bottomCount: 4, shoeCount: 2 },
        gapCallouts: [],
        strengthHighlights: [],
      },
      trendRelevance: {
        score: null, hasFallback: true,
        fallbackReason: 'Upload a style guide to enable trend relevance scoring.',
        annotations: [], onTrendCount: 0, neutralCount: 0, datedCount: 0,
        gapCallouts: [], strengthHighlights: [],
      },
    },
    contributions: {
      essentialsCoverage: { rawScore: 80, weight: 0.4, weightedContribution: 32 },
      versatilityFunctionality: { rawScore: 78, weight: 0.35, weightedContribution: 27 },
      trendRelevance: { rawScore: 0, weight: 0.25, weightedContribution: 13 },
    },
    gapCallouts: [],
    strengthHighlights: ['Essentials coverage is strong.'],
    trendAnnotations: [],
    summary: 'Your wardrobe scores 82/100 — a strong result.',
    metadata: {
      scoringVersion: '1.0.0',
      generatedAt: '2026-12-08T00:00:00.000Z',
      closetItemCount: 12,
      styleGuidesUsed: false,
      fallbackFlags: { trendRelevance: true },
    },
  };
}

beforeEach(() => {
  analyseClosetMock.mockReset();
  getScoreMock.mockReset();
  analyseClosetMock.mockResolvedValue({ success: true, data: mockAnalysis(), error: null });
  getScoreMock.mockResolvedValue(mockScore());
});

describe('useWardrobeIntelligence (WP4)', () => {
  it('load() loads both deterministic layers with no AI call on open', async () => {
    const { result } = renderHook(() => useWardrobeIntelligence());
    await act(async () => {
      await result.current.load();
    });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.analysis?.total_score).toBe(82);
    expect(result.current.score?.compositeScore).toBe(82);
    expect(result.current.hasError).toBe(false);
    expect(result.current.analysisError).toBeNull();
    expect(analyseClosetMock).toHaveBeenCalledTimes(1);
    expect(analyseClosetMock).toHaveBeenCalledWith(undefined);
    expect(getScoreMock).toHaveBeenCalledTimes(1);
  });

  it('refreshInsights() is the only path that passes forceRefresh (one paid call)', async () => {
    const { result } = renderHook(() => useWardrobeIntelligence());
    await act(async () => {
      await result.current.load();
    });
    await act(async () => {
      await result.current.refreshInsights();
    });
    expect(analyseClosetMock).toHaveBeenCalledTimes(2);
    expect(analyseClosetMock).toHaveBeenLastCalledWith({ forceRefresh: true });
    expect(result.current.isRefreshingInsights).toBe(false);
  });

  it('recalculate() re-runs the deterministic layers without forceRefresh', async () => {
    const { result } = renderHook(() => useWardrobeIntelligence());
    await act(async () => {
      await result.current.load();
    });
    await act(async () => {
      await result.current.recalculate();
    });
    expect(analyseClosetMock).toHaveBeenCalledTimes(2);
    expect(analyseClosetMock).toHaveBeenLastCalledWith(undefined);
    expect(result.current.isRecalculating).toBe(false);
  });

  it('below the ≥10 gate the score still loads and the destination degrades instead of erroring', async () => {
    analyseClosetMock.mockResolvedValue({
      success: false,
      data: null,
      error: { code: 'CLOSET_ANALYSE_FAILED', message: CLOSET_ANALYSIS_INSUFFICIENT_ITEMS_MESSAGE },
    });
    const { result } = renderHook(() => useWardrobeIntelligence());
    await act(async () => {
      await result.current.load();
    });
    expect(result.current.analysis).toBeNull();
    expect(result.current.isBelowGate).toBe(true);
    expect(result.current.analysisError).toBe(CLOSET_ANALYSIS_INSUFFICIENT_ITEMS_MESSAGE);
    // The deterministic score is still there — the screen shows what can be
    // calculated honestly instead of a dead error.
    expect(result.current.score?.compositeScore).toBe(82);
    expect(result.current.hasError).toBe(false);
  });

  it('a non-gate analysis failure still leaves the score visible (no full error)', async () => {
    analyseClosetMock.mockResolvedValue({
      success: false,
      data: null,
      error: { code: 'CLOSET_ANALYSE_FAILED', message: 'Database unavailable.' },
    });
    const { result } = renderHook(() => useWardrobeIntelligence());
    await act(async () => {
      await result.current.load();
    });
    expect(result.current.analysis).toBeNull();
    expect(result.current.isBelowGate).toBe(false);
    expect(result.current.analysisError).toBe('Database unavailable.');
    expect(result.current.score?.compositeScore).toBe(82);
    expect(result.current.hasError).toBe(false);
  });

  it('both layers failing is the only full-error state', async () => {
    analyseClosetMock.mockResolvedValue({
      success: false,
      data: null,
      error: { code: 'CLOSET_ANALYSE_FAILED', message: 'Database unavailable.' },
    });
    getScoreMock.mockRejectedValue(new Error('Database unavailable.'));
    const { result } = renderHook(() => useWardrobeIntelligence());
    await act(async () => {
      await result.current.load();
    });
    expect(result.current.analysis).toBeNull();
    expect(result.current.score).toBeNull();
    expect(result.current.hasError).toBe(true);
    expect(result.current.error).toBe('Database unavailable.');
  });
});

// WP5: a failed refresh/recalculate never clears a good result — the
// previous analysis stays on screen, the failure is classified (never the
// raw service text), and the paid refresh path can't double-fire.
describe('useWardrobeIntelligence (WP5)', () => {
  it('a failed refresh preserves the previous analysis and reports a classified refreshFailure', async () => {
    const { result } = renderHook(() => useWardrobeIntelligence());
    await act(async () => {
      await result.current.load();
    });
    expect(result.current.analysis?.total_score).toBe(82);

    analyseClosetMock.mockResolvedValueOnce({
      success: false,
      data: null,
      error: { code: 'CLOSET_ANALYSE_FAILED', message: 'Database unavailable.' },
    });
    await act(async () => {
      await result.current.refreshInsights();
    });

    // The good result stays; the failure is named, never rendered raw.
    expect(result.current.analysis?.total_score).toBe(82);
    expect(result.current.score?.compositeScore).toBe(82);
    expect(result.current.refreshFailure?.kind).toBe('unknown');
    expect(result.current.refreshFailure?.message).toBe('Please try again.');
    expect(result.current.hasError).toBe(false);
    expect(result.current.analysisError).toBeNull();
    expect(result.current.isRefreshingInsights).toBe(false);
  });

  it('a failed recalculate preserves the previous analysis too', async () => {
    const { result } = renderHook(() => useWardrobeIntelligence());
    await act(async () => {
      await result.current.load();
    });
    analyseClosetMock.mockResolvedValueOnce({
      success: false,
      data: null,
      error: { code: 'CLOSET_ANALYSE_FAILED', message: 'Database unavailable.' },
    });
    await act(async () => {
      await result.current.recalculate();
    });
    expect(result.current.analysis?.total_score).toBe(82);
    expect(result.current.refreshFailure).not.toBeNull();
  });

  it('the gate on refresh does not preserve a stale analysis', async () => {
    const { result } = renderHook(() => useWardrobeIntelligence());
    await act(async () => {
      await result.current.load();
    });
    // The wardrobe shrank below 10 eligible items: the previous analysis
    // no longer describes it, so the honest state is the gate itself.
    analyseClosetMock.mockResolvedValueOnce({
      success: false,
      data: null,
      error: { code: 'CLOSET_ANALYSE_FAILED', message: CLOSET_ANALYSIS_INSUFFICIENT_ITEMS_MESSAGE },
    });
    await act(async () => {
      await result.current.refreshInsights();
    });
    expect(result.current.analysis).toBeNull();
    expect(result.current.isBelowGate).toBe(true);
    expect(result.current.refreshFailure).toBeNull();
  });

  it('two concurrent refreshInsights calls fire exactly one forceRefresh', async () => {
    const { result } = renderHook(() => useWardrobeIntelligence());
    await act(async () => {
      await result.current.load();
    });
    analyseClosetMock.mockClear();
    await act(async () => {
      await Promise.all([result.current.refreshInsights(), result.current.refreshInsights()]);
    });
    expect(analyseClosetMock).toHaveBeenCalledTimes(1);
    expect(analyseClosetMock).toHaveBeenCalledWith({ forceRefresh: true });
    expect(result.current.isRefreshingInsights).toBe(false);
  });

  it('a successful load after a failed refresh clears refreshFailure', async () => {
    const { result } = renderHook(() => useWardrobeIntelligence());
    await act(async () => {
      await result.current.load();
    });
    analyseClosetMock.mockResolvedValueOnce({
      success: false,
      data: null,
      error: { code: 'CLOSET_ANALYSE_FAILED', message: 'Database unavailable.' },
    });
    await act(async () => {
      await result.current.refreshInsights();
    });
    expect(result.current.refreshFailure).not.toBeNull();
    await act(async () => {
      await result.current.load();
    });
    expect(result.current.refreshFailure).toBeNull();
    expect(result.current.analysis?.total_score).toBe(82);
  });
});
