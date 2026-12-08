// ── Wardrobe intelligence: the unified destination's data hook (WP4) ─────────
// One hook loads the two deterministic layers together — the WP1b analysis
// (score, breakdown, composition, delta, stylist interpretation) and the
// Wardrobe Score result (essentials/versatility/trend detail, strengths,
// gaps). Both are free, offline, deterministic; both compute from the same
// inventory through the same 40/35/25 engine, so the hero number is the
// analysis total_score and the score result supplies composition detail only.
//
// Three operations, distinct in cost and in the UI:
//  - load() — the open path: deterministic layers fresh, interpretation from
//    the snapshot. Zero AI calls.
//  - recalculate() — re-runs the deterministic layers (free, offline). This
//    is also what pull-to-refresh does; it never touches the AI.
//  - refreshInsights() — the explicit paid action: one AI interpretation
//    call (forceRefresh). Opening the screen never does this.
//
// Below the ≥10-eligible gate the analysis service throws, but the
// deterministic score still computes — the hook keeps the score and reports
// the gate, so the screen shows what can be calculated honestly (score +
// composition) with the unlock explanation, instead of a dead error. The
// gate protects the AI interpretation and the analysis snapshot chain, not
// the deterministic math (see the tracker §23 gate investigation).

import { useCallback, useState } from 'react';

import { closetService } from '@/services/closet';
import { wardrobeScoreService, type WardrobeScore } from '@/services/wardrobe-score';
import { CLOSET_ANALYSIS_INSUFFICIENT_ITEMS_MESSAGE } from '@/lib/closet-ai/closet-analysis-service';
import type { ClosetAnalyseResponse } from '@/types/api';

export type WardrobeIntelligenceData = {
  /** The WP1b analysis, or null when the gate (or another error) blocked it. */
  analysis: ClosetAnalyseResponse | null;
  /** The Wardrobe Score result (essentials/versatility/trend detail), or null while loading/failed. */
  score: WardrobeScore | null;
  /** True while either deterministic layer is loading. */
  isLoading: boolean;
  /** True while an explicit recalculation is running. */
  isRecalculating: boolean;
  /** True while the paid AI refresh is running. */
  isRefreshingInsights: boolean;
  /** The analysis-layer error (the ≥10 gate message, or a load failure). Null when the analysis loaded. */
  analysisError: string | null;
  /** True when the analysis is blocked by the ≥10-eligible gate specifically. */
  isBelowGate: boolean;
  /** True when both layers failed to load at all. */
  hasError: boolean;
  /** Combined load error message for the full-error state (both layers failed). */
  error: string | null;
  load: () => Promise<void>;
  recalculate: () => Promise<void>;
  refreshInsights: () => Promise<void>;
};

export function useWardrobeIntelligence(): WardrobeIntelligenceData {
  const [analysis, setAnalysis] = useState<ClosetAnalyseResponse | null>(null);
  const [score, setScore] = useState<WardrobeScore | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [isRefreshingInsights, setIsRefreshingInsights] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadLayers = useCallback(async (options?: { forceInsights?: boolean }) => {
    const [analysisResult, scoreResult] = await Promise.all([
      closetService.analyseCloset(options?.forceInsights ? { forceRefresh: true } : undefined),
      wardrobeScoreService.getScore().then(
        (data) => ({ success: true as const, data }),
        (err: unknown) => ({
          success: false as const,
          data: null,
          error: err instanceof Error ? err.message : 'Failed to load wardrobe score.',
        }),
      ),
    ]);

    // Analysis layer — the gate error is not a failure of the destination:
    // the deterministic score below still renders (see the header comment).
    if (analysisResult.success && analysisResult.data) {
      setAnalysis(analysisResult.data);
      setAnalysisError(null);
    } else {
      setAnalysis(null);
      setAnalysisError(analysisResult.error?.message ?? 'Could not analyse your closet. Please try again.');
    }

    if (scoreResult.success && scoreResult.data) {
      setScore(scoreResult.data);
    } else {
      setScore(null);
    }

    // Full error only when BOTH layers failed — one working layer is enough
    // to show an honest partial destination.
    if ((!analysisResult.success || !analysisResult.data) && !scoreResult.success) {
      setError(analysisResult.error?.message ?? 'Could not load wardrobe intelligence. Please try again.');
    } else {
      setError(null);
    }
  }, []);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      await loadLayers();
    } finally {
      setIsLoading(false);
    }
  }, [loadLayers]);

  const recalculate = useCallback(async () => {
    setIsRecalculating(true);
    try {
      await loadLayers();
    } finally {
      setIsRecalculating(false);
    }
  }, [loadLayers]);

  const refreshInsights = useCallback(async () => {
    setIsRefreshingInsights(true);
    try {
      await loadLayers({ forceInsights: true });
    } finally {
      setIsRefreshingInsights(false);
    }
  }, [loadLayers]);

  return {
    analysis,
    score,
    isLoading,
    isRecalculating,
    isRefreshingInsights,
    analysisError,
    isBelowGate: analysisError === CLOSET_ANALYSIS_INSUFFICIENT_ITEMS_MESSAGE,
    hasError: error !== null,
    error,
    load,
    recalculate,
    refreshInsights,
  };
}
