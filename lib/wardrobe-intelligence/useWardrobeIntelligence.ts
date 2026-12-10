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

import { useCallback, useRef, useState } from 'react';

import { closetService } from '@/services/closet';
import { wardrobeScoreService, type WardrobeScore } from '@/services/wardrobe-score';
import { CLOSET_ANALYSIS_INSUFFICIENT_ITEMS_MESSAGE } from '@/lib/closet-ai/closet-analysis-service';
import { classifyGenerationError, type GenerationFailure } from '@/lib/generation-errors';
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
  /** The classified analysis failure, for the screen's transient-failure copy. Null when the analysis loaded. */
  analysisFailure: GenerationFailure | null;
  /** True when the analysis is blocked by the ≥10-eligible gate specifically. */
  isBelowGate: boolean;
  /** True when both layers failed to load at all. */
  hasError: boolean;
  /** Combined load error message for the full-error state (both layers failed). */
  error: string | null;
  /**
   * Set when a recalculate/refresh failed while a previous analysis exists:
   * the previous result stays on screen and this names the failure, so the
   * screen can offer a retry without ever clearing a good result (WP5).
   * Null otherwise — including after a successful load.
   */
  refreshFailure: GenerationFailure | null;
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
  const [analysisFailure, setAnalysisFailure] = useState<GenerationFailure | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshFailure, setRefreshFailure] = useState<GenerationFailure | null>(null);
  // Ref mirror of the analysis, so loadLayers can decide whether a good
  // result exists to preserve when a refresh/recalculate fails — the
  // callback itself closes over no state.
  const analysisRef = useRef<ClosetAnalyseResponse | null>(null);
  // WP5: refreshInsights is the paid path — a double-tap must not start a
  // second forceRefresh while one is in flight. (The service dedups the AI
  // call itself by fingerprint, but the hook guard also prevents duplicate
  // deterministic work and duplicate snapshot rows.)
  const refreshInFlightRef = useRef(false);

  const loadLayers = useCallback(async (options?: { forceInsights?: boolean; preservePrevious?: boolean }) => {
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
      analysisRef.current = analysisResult.data;
      setAnalysisError(null);
      setAnalysisFailure(null);
      setRefreshFailure(null);
    } else {
      const failure = classifyGenerationError(analysisResult.error);
      // WP5: a failed refresh/recalculate never clears a good result — keep
      // the previous analysis on screen and name the failure, so the screen
      // can offer a retry. The gate is the exception: if the wardrobe
      // shrank below 10 eligible items, the previous analysis no longer
      // describes the wardrobe, so the honest state is the gate itself.
      const canPreserve =
        options?.preservePrevious === true && analysisRef.current !== null && failure.kind !== 'below-gate';
      if (canPreserve) {
        setRefreshFailure(failure);
      } else {
        setAnalysis(null);
        analysisRef.current = null;
        setAnalysisError(analysisResult.error?.message ?? 'Could not analyse your closet. Please try again.');
        setAnalysisFailure(failure);
        setRefreshFailure(null);
      }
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
      await loadLayers({ preservePrevious: true });
    } finally {
      setIsRecalculating(false);
    }
  }, [loadLayers]);

  const refreshInsights = useCallback(async () => {
    if (refreshInFlightRef.current) return;
    refreshInFlightRef.current = true;
    setIsRefreshingInsights(true);
    try {
      await loadLayers({ forceInsights: true, preservePrevious: true });
    } finally {
      setIsRefreshingInsights(false);
      refreshInFlightRef.current = false;
    }
  }, [loadLayers]);

  return {
    analysis,
    score,
    isLoading,
    isRecalculating,
    isRefreshingInsights,
    analysisError,
    analysisFailure,
    isBelowGate: analysisError === CLOSET_ANALYSIS_INSUFFICIENT_ITEMS_MESSAGE,
    hasError: error !== null,
    error,
    refreshFailure,
    load,
    recalculate,
    refreshInsights,
  };
}
