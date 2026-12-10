import { useEffect, useMemo, useRef, useState } from 'react';
import { router } from 'expo-router';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

import { outfitsService } from '@/services/outfits';
import { parseLookInput, type LookRouteParams } from '@/lib/look-route';
import type { GenerateOutfitsResponse } from '@/types/api';
import { LOOK_TIER_OPTIONS, type CreateLookInput, type LookTierSlug } from '@/types/look-request';
import { trackCreateLookCompleted, trackCreateLookFailed } from '@/lib/analytics';
import { recordError, log } from '@/lib/crashlytics';
import { useTrendiness } from '@/hooks/use-trendiness';
import { useFragranceVariety } from '@/hooks/use-fragrance-variety';
import { classifyGenerationError, type GenerationFailure } from '@/lib/generation-errors';
import { record, persistTimings } from '@/lib/generation-timing';
import {
  applySketchStateToRecommendation,
  initialSketchState,
  isSketchTerminal,
  ORPHANED_SKETCH_MESSAGE,
  type SketchJobState,
} from './sketch-state';

export function useResultsData(stableParams: LookRouteParams & { requestId: string }) {
  const [response, setResponse] = useState<GenerateOutfitsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  // Tiers still being fetched from OpenAI (shown as loading placeholders in results view)
  const [loadingTiers, setLoadingTiers] = useState<LookTierSlug[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // WP5: the classified fetch failure, for the screen's canonical ErrorState.
  // errorMessage stays as the shared string channel (regeneration failures
  // report through it from useResultsActions); this is the fetch path's
  // classified twin, never raw provider text.
  const [errorFailure, setErrorFailure] = useState<GenerationFailure | null>(null);
  const [regeneratingTiers, setRegeneratingTiers] = useState<LookTierSlug[]>([]);
  // Ref mirrors state so the sketch-poll callback always sees the current regenerating set
  // without needing to re-create the interval on every state change.
  const regeneratingTiersRef = useRef<LookTierSlug[]>([]);
  const [tierGenerations, setTierGenerations] = useState<Partial<Record<LookTierSlug, number>>>({});
  const generateAbortRef = useRef<AbortController | null>(null);
  // P1 decoupling — the illustration axis per tier, independent of the
  // recommendation axis (isLoading / loadingTiers). A tier's card
  // renders the moment its recommendation is Ready; its illustration
  // state lives here so the screen can poll it, retry it, and gate
  // comparison on it without re-reading the response.
  const [tierSketchStates, setTierSketchStates] = useState<Partial<Record<LookTierSlug, SketchJobState>>>({});
  const [tierSketchJobIds, setTierSketchJobIds] = useState<Partial<Record<LookTierSlug, string | null>>>({});
  // 'request-submitted' records once per requestId — a retry of the
  // same request is not a new submit.
  const submittedRecordedRef = useRef<Set<string>>(new Set());

  function setTierSketchState(tier: LookTierSlug, state: SketchJobState, jobId?: string | null) {
    setTierSketchStates((prev) => (prev[tier] === state ? prev : { ...prev, [tier]: state }));
    if (jobId !== undefined) {
      setTierSketchJobIds((prev) => (prev[tier] === jobId ? prev : { ...prev, [tier]: jobId }));
    }
  }

  // Applies one terminal registry state for a tier (orphan check /
  // cancel re-read): response + sketch state together, so the card,
  // the compare gate, and the poll targets all agree. Never overwrites
  // a terminal state the tier has since reached.
  function applyRegistrySketch(
    tier: LookTierSlug,
    sketch: { sketchStatus: 'pending' | 'ready' | 'failed' | 'cancelled'; sketchImageUrl: string | null; sketchErrorMessage?: string },
  ) {
    if (sketch.sketchStatus === 'pending') return;
    const nextState: SketchJobState = sketch.sketchStatus;
    setTierSketchStates((prev) => {
      const current = prev[tier];
      if (current !== undefined && isSketchTerminal(current)) return prev;
      return { ...prev, [tier]: nextState };
    });
    setResponse((current) => {
      if (!current) return current;
      return {
        ...current,
        recommendations: current.recommendations.map((r) => {
          if (r.tier !== tier) return r;
          return applySketchStateToRecommendation(
            { ...r, sketchImageUrl: sketch.sketchImageUrl ?? r.sketchImageUrl, sketchErrorMessage: sketch.sketchErrorMessage ?? r.sketchErrorMessage },
            nextState,
          );
        }),
      };
    });
  }

  const trendiness = useTrendiness();
  const fragranceVariety = useFragranceVariety();
  const parsedInput = useMemo(() => parseLookInput(stableParams), [stableParams]);

  // Keep ref in sync so the poll closure always reads the current set without re-creating the interval.
  useEffect(() => {
    regeneratingTiersRef.current = regeneratingTiers;
  }, [regeneratingTiers]);

  // Keep screen awake while generating (initial load or remaining tiers still loading).
  // Both deps live in this hook so the effect needs no cross-hook access.
  useEffect(() => {
    if (isLoading || loadingTiers.length > 0) {
      void activateKeepAwakeAsync();
    } else {
      void deactivateKeepAwake();
    }
    return () => { void deactivateKeepAwake(); };
  }, [isLoading, loadingTiers.length]);

  async function fetchOutfits(requestId: string, input: CreateLookInput | null) {
    // WP5: in-flight guard — generateAbortRef is non-null while a fetch is
    // running (it holds the live AbortController), so a second call —
    // a double-tap on "Try again", or the mount effect firing again —
    // returns instead of starting a second paid generation for the same
    // request. The ref is cleared on every completion path below.
    if (generateAbortRef.current) return;
    setIsLoading(true);
    setErrorMessage(null);
    setErrorFailure(null);

    const controller = new AbortController();
    generateAbortRef.current = controller;

    if (!input) {
      // Fetching an existing result — no progressive loading needed.
      const serviceResponse = await outfitsService.getOutfitResult(requestId);
      generateAbortRef.current = null;
      if (controller.signal.aborted) return;
      if (!serviceResponse.success || !serviceResponse.data) {
        const failure = classifyGenerationError(serviceResponse.error);
        setErrorFailure(failure);
        setErrorMessage(failure.message);
      } else {
        setResponse(serviceResponse.data);
        // Seed the illustration axis from the persisted rows so the
        // screen can poll, retry, and gate comparison on reopen — a
        // persisted 'pending' sketch with no live job is orphaned and
        // gets its retry affordance from the orphan check below.
        for (const rec of serviceResponse.data.recommendations) {
          setTierSketchState(rec.tier, initialSketchState(rec.sketchStatus), rec.sketchJobId ?? null);
        }
      }
      setIsLoading(false);
      return;
    }

    // Progressive generation: fire tiers sequentially in canonical order.
    const tiersInOrder = LOOK_TIER_OPTIONS.filter((t) => input.selectedTiers.includes(t));
    setLoadingTiers(tiersInOrder);

    let mergedResponse: GenerateOutfitsResponse | null = null;

    // No auto-regeneration on revisit: adopt every tier the persisted
    // result already has instead of re-spending a paid styling
    // request for it. A fresh submit has no persisted row (the form
    // mints a new requestId per submit), so this is a fast local
    // no-op on the normal path — and a retry after a partial failure
    // only re-generates the tiers that actually failed.
    const persistedResult = await outfitsService.getOutfitResult(requestId).catch(() => null);
    if (controller.signal.aborted) return;
    if (persistedResult?.success && persistedResult.data) {
      const persistedTiers = persistedResult.data.recommendations.filter((r) => tiersInOrder.includes(r.tier));
      if (persistedTiers.length > 0) {
        mergedResponse = { ...persistedResult.data, recommendations: persistedTiers };
        for (const rec of persistedTiers) {
          setTierSketchState(rec.tier, initialSketchState(rec.sketchStatus), rec.sketchJobId ?? null);
          record('recommendation-ready', {
            requestId,
            tier: rec.tier,
            detail: { point: 'ui-state-set', source: 'persisted' },
          });
        }
        setResponse(mergedResponse);
        setIsLoading(false);
        trackCreateLookCompleted({ tier_count: tiersInOrder.length });
        log(`Look generated: ${requestId} (adopted ${persistedTiers.length} persisted tier(s))`);
      }
    }

    for (const tier of tiersInOrder) {
      if (controller.signal.aborted) return;

      // Already adopted above — no generation for this tier.
      if (mergedResponse?.recommendations.some((r) => r.tier === tier)) {
        setLoadingTiers((prev) => prev.filter((t) => t !== tier));
        continue;
      }

      // The submit for timing purposes is the first fresh tier
      // generation of this request — a partial resume (some tiers
      // adopted, one fresh) is not a new submit.
      if (!submittedRecordedRef.current.has(requestId)) {
        submittedRecordedRef.current.add(requestId);
        record('request-submitted', { requestId });
      }

      const serviceResponse = await outfitsService.generateOutfits(
        {
          ...input,
          requestId,
          selectedTiers: tiersInOrder,
          generateOnlyTier: tier,
          trendiness,
          fragranceVariety,
          hemisphere: input.weatherContext?.hemisphere ?? undefined,
          region: input.weatherContext?.countryCode ?? undefined,
        },
        { signal: controller.signal },
      );

      if (controller.signal.aborted) return;

      if (!serviceResponse.success || !serviceResponse.data) {
        setLoadingTiers((prev) => prev.filter((t) => t !== tier));
        if (!mergedResponse) {
          // First tier failed — surface the error as a full failure.
          const failure = classifyGenerationError(serviceResponse.error);
          setErrorFailure(failure);
          setErrorMessage(failure.message);
          trackCreateLookFailed({ error: serviceResponse.error?.code });
          recordError(
            new Error(serviceResponse.error?.message ?? 'Outfit generation failed'),
            'create_look_generation',
          );
          setIsLoading(false);
          generateAbortRef.current = null;
          return;
        }
        // Subsequent tier failed — skip it, continue with remaining tiers.
        log(`[tier-generation] tier '${tier}' failed: ${serviceResponse.error?.code} — ${serviceResponse.error?.message}`);
        recordError(
          new Error(`Tier generation failed: ${tier} — ${serviceResponse.error?.message ?? 'unknown'}`),
          'tier_generation_failure',
        );
        continue;
      }

      const tierData = serviceResponse.data;
      const newRec = tierData.recommendations.find((r) => r.tier === tier);
      if (!newRec) {
        log(`[tier-generation] tier '${tier}' succeeded but recommendation not found in response. Returned tiers: ${tierData.recommendations.map((r) => r.tier).join(', ')}`);
      }

      if (newRec) {
        // P1 decoupling: the call returns as soon as the recommendation
        // is Ready (text + persistence); the illustration runs
        // concurrently and lands via the poll. The card renders now.
        setTierSketchState(tier, initialSketchState(newRec.sketchStatus), newRec.sketchJobId ?? null);
        record('recommendation-ready', {
          requestId,
          tier,
          detail: { point: 'ui-state-set', source: 'generated' },
        });
      }

      if (!mergedResponse) {
        // First tier done: show results immediately with this tier + placeholders for the rest.
        mergedResponse = tierData;
        setResponse(tierData);
        setIsLoading(false);
        trackCreateLookCompleted({ tier_count: tiersInOrder.length });
        log(`Look generated: ${requestId} (first tier: ${tier})`);
      } else if (newRec) {
        // Merge subsequent tier into the existing response.
        const previousResponse = mergedResponse as GenerateOutfitsResponse;
        const nextResponse: GenerateOutfitsResponse = {
          ...previousResponse,
          recommendations: [...previousResponse.recommendations, newRec],
        };
        mergedResponse = nextResponse;
        setResponse(nextResponse);
      }

      setLoadingTiers((prev) => prev.filter((t) => t !== tier));
    }

    generateAbortRef.current = null;
  }

  function handleCancelGeneration() {
    generateAbortRef.current?.abort();
    // Cancel outstanding sketch jobs for tiers whose recommendations
    // already landed — the in-flight tier's abort covers its own jobs.
    // Completed recommendations persist in the DB either way.
    void outfitsService.cancelOutfitSketches?.(stableParams.requestId);
    router.back();
  }

  function handleRetry() {
    if (stableParams.requestId) {
      void fetchOutfits(stableParams.requestId, parsedInput);
    }
  }

  /**
   * "Try with your entire closet" — the recovery action on an
   * `insufficient-wardrobe` failure (see the screen's ErrorState wiring).
   * Re-issues the exact same request with the wardrobe scope cleared,
   * rather than the identical-input retry `handleRetry` offers.
   */
  function handleRetryWithEntireCloset() {
    if (stableParams.requestId && parsedInput) {
      void fetchOutfits(stableParams.requestId, { ...parsedInput, collectionId: null });
    }
  }

  // Tiers whose illustrations are still in flight — the screen polls
  // getOutfitResult for exactly these (via useResultsPolling). Derives
  // from the illustration axis, not the persisted row, so a cancelled
  // tier (whose row still reads 'pending') stops polling.
  const pendingSketchTiers = useMemo(() => {
    if (!response) return [];
    return response.recommendations
      .filter((rec) => {
        const state = tierSketchStates[rec.tier];
        return state !== undefined && !isSketchTerminal(state);
      })
      .map((rec) => rec.tier);
  }, [response, tierSketchStates]);

  // Applies one poll tick's persisted response. Merges by tier: the
  // polled data wins where present, regenerating tiers keep their
  // in-flight recommendation, and tiers the tick has not seen yet (a
  // just-finished tier whose upsert the tick predates) are kept from
  // the current response — a poll tick must never remove a
  // recommendation. Sketch states only move toward terminal; a
  // 'pending' poll result never downgrades a state already held.
  function applyPollResult(data: GenerateOutfitsResponse) {
    setResponse((current) => {
      if (!current) return data;
      const protecting = regeneratingTiersRef.current;
      const merged = data.recommendations.map((newRec) =>
        protecting.includes(newRec.tier)
          ? (current.recommendations.find((r) => r.tier === newRec.tier) ?? newRec)
          : newRec,
      );
      for (const rec of current.recommendations) {
        if (!merged.some((m) => m.tier === rec.tier)) merged.push(rec);
      }
      return { ...data, recommendations: merged };
    });
    for (const rec of data.recommendations) {
      const next = initialSketchState(rec.sketchStatus);
      if (next !== 'ready' && next !== 'failed') continue;
      setTierSketchStates((prev) => {
        const current = prev[rec.tier];
        if (current !== undefined && isSketchTerminal(current)) return prev;
        if (current === next) return prev;
        return { ...prev, [rec.tier]: next };
      });
      if (rec.sketchJobId) {
        setTierSketchJobIds((prev) => (prev[rec.tier] === rec.sketchJobId ? prev : { ...prev, [rec.tier]: rec.sketchJobId }));
      }
    }
  }

  // Retries ONLY one failed/cancelled illustration — no new styling
  // request, no new vision call (see retryOutfitSketch). Returns false
  // when the service has no retry entry point or the retry itself
  // failed, so the screen can toast; the tier stays failed with its
  // retry affordance in that case.
  const sketchRetryInFlightRef = useRef<Set<LookTierSlug>>(new Set());
  async function handleRetrySketch(tier: LookTierSlug): Promise<boolean> {
    const requestId = stableParams.requestId;
    if (!requestId || sketchRetryInFlightRef.current.has(tier)) return false;
    const state = tierSketchStates[tier];
    if (state !== 'failed' && state !== 'cancelled') return false;
    sketchRetryInFlightRef.current.add(tier);
    try {
      const result = await outfitsService.retryOutfitSketch?.(requestId, tier);
      if (!result?.success || !result.data) return false;
      record('illustration-initiated', { requestId, tier });
      setTierSketchState(tier, 'queued', result.data.jobId);
      // Return the card to its pending composition optimistically; the
      // poll picks the completed illustration up when it lands.
      setResponse((current) => {
        if (!current) return current;
        return {
          ...current,
          recommendations: current.recommendations.map((r) =>
            r.tier === tier ? { ...r, sketchStatus: 'pending' as const, sketchImageUrl: null, sketchErrorMessage: null } : r,
          ),
        };
      });
      return true;
    } finally {
      sketchRetryInFlightRef.current.delete(tier);
    }
  }

  // ── Orphaned-sketch check (one shot per jobId) ───────────────────────────
  // Same as MultiLookResults: the registry is session-lived, so a
  // persisted 'pending' sketch re-read on reopen may have no live job.
  // NOT_FOUND surfaces the retry affordance instead of spinning forever.
  const orphanCheckedJobIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    for (const rec of response?.recommendations ?? []) {
      const jobId = tierSketchJobIds[rec.tier];
      const state = tierSketchStates[rec.tier];
      if (!jobId || state === undefined || isSketchTerminal(state)) continue;
      if (orphanCheckedJobIdsRef.current.has(jobId)) continue;
      orphanCheckedJobIdsRef.current.add(jobId);
      void outfitsService.getOutfitSketch?.(jobId).then((result) => {
        if (!result) return;
        if (!result.success) {
          if (result.error?.code === 'NOT_FOUND') {
            applyRegistrySketch(rec.tier, { sketchStatus: 'failed', sketchImageUrl: null, sketchErrorMessage: ORPHANED_SKETCH_MESSAGE });
          }
          return;
        }
        if (result.data) applyRegistrySketch(rec.tier, result.data);
      });
    }
  }, [response, tierSketchStates, tierSketchJobIds]);

  // ── Illustration timing: one record per terminal transition ────────────
  const prevTierSketchStatesRef = useRef<Partial<Record<LookTierSlug, SketchJobState>>>({});
  useEffect(() => {
    const prev = prevTierSketchStatesRef.current;
    for (const rec of response?.recommendations ?? []) {
      const was = prev[rec.tier] ?? 'not-started';
      const now = tierSketchStates[rec.tier];
      if (now !== undefined && !isSketchTerminal(was) && isSketchTerminal(now)) {
        record('illustration-complete', { requestId: stableParams.requestId, tier: rec.tier, outcome: now });
      }
      if (now !== undefined) prev[rec.tier] = now;
    }
  }, [response, tierSketchStates, stableParams.requestId]);

  // ── Final completion: all tiers terminal + poll stopped ─────────────────
  const generationCompleteRecordedRef = useRef(false);
  useEffect(() => {
    if (generationCompleteRecordedRef.current) return;
    if (isLoading || loadingTiers.length > 0 || !response) return;
    const allTerminal = response.recommendations.every((rec) => {
      const state = tierSketchStates[rec.tier];
      return state !== undefined && isSketchTerminal(state);
    });
    if (!allTerminal) return;
    generationCompleteRecordedRef.current = true;
    const allReady = response.recommendations.every((rec) => tierSketchStates[rec.tier] === 'ready');
    record('generation-complete', { requestId: stableParams.requestId, outcome: allReady ? 'completed' : 'partial' });
    void persistTimings(stableParams.requestId);
  }, [isLoading, loadingTiers.length, response, tierSketchStates, stableParams.requestId]);

  useEffect(() => {
    if (!stableParams.requestId) {
      setIsLoading(false);
      const failure = classifyGenerationError('Missing request id.');
      setErrorFailure(failure);
      setErrorMessage(failure.message);
      return;
    }

    void fetchOutfits(stableParams.requestId, parsedInput);
    // fetchOutfits is stable within the effect — deps are the actual inputs
  }, [stableParams.requestId, parsedInput]);

  return {
    response,
    setResponse,
    isLoading,
    loadingTiers,
    errorMessage,
    setErrorMessage,
    errorFailure,
    regeneratingTiers,
    setRegeneratingTiers,
    regeneratingTiersRef,
    tierGenerations,
    setTierGenerations,
    parsedInput,
    handleCancelGeneration,
    handleRetry,
    handleRetryWithEntireCloset,
    // P1 decoupling: the per-tier illustration axis and its poll/retry
    // entry points, for the screen's poll wiring and card props.
    tierSketchStates,
    tierSketchJobIds,
    pendingSketchTiers,
    applyPollResult,
    handleRetrySketch,
  };
}
