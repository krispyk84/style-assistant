import { useEffect, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';

import { useToast } from '@/components/ui/toast-provider';
import { loadAppSettings } from '@/lib/app-settings-storage';
import { GENERATION_DEFAULT_LOOK_COUNT } from '@/lib/generation-commitment';
import { classifyGenerationError, type GenerationFailure } from '@/lib/generation-errors';
import { assignClosetOutfitToWeekDay, loadSavedClosetOutfits, saveClosetOutfitToFavourites } from '@/lib/closet-outfit-storage';
import { record, persistTimings } from '@/lib/generation-timing';
import { randomUuid } from '@/lib/uuid';
import { loadWeatherContext } from '@/lib/weather-storage';
import { closetService } from '@/services/closet';
import { useWardrobes } from '@/hooks/use-wardrobes';
import type { ClosetGeneratedOutfit } from '@/types/api';
import type { LookTierSlug } from '@/types/look-request';

export type GenerateOutfitsStage = 'loading' | 'outfits' | 'variations-loading' | 'variations' | 'error';

export function useGenerateOutfitsResults() {
  const params = useLocalSearchParams<{ formality?: string; additionalDetails?: string; count?: string; collectionId?: string }>();
  const formality = (params.formality as LookTierSlug | undefined) ?? 'smart-casual';
  const additionalDetails = params.additionalDetails;
  // D02 (Package 03): a missing/invalid count falls back to the shared
  // default (3), not 5. The only caller always passes an explicit count.
  const parsedCount = Number(params.count);
  const requestedCount: 1 | 3 | 5 = parsedCount === 1 || parsedCount === 3 || parsedCount === 5 ? parsedCount : GENERATION_DEFAULT_LOOK_COUNT;
  // Wardrobe scope (C04) — threaded from the Build-from-closet modal via
  // the route; null means All my closet. The same scope governs the base
  // generation and the variations below — a variation must never widen
  // back to the whole closet. State, not a plain const, so an
  // "insufficient-wardrobe" failure's "Try with your entire closet" retry
  // (see loadOutfits' overrideCollectionId) can widen it for this run.
  const [collectionId, setCollectionId] = useState<string | null>(() => params.collectionId ?? null);
  const { getName } = useWardrobes();
  const wardrobeName = collectionId ? getName(collectionId) : null;
  // "From <wardrobe>" provenance — the name resolves from the live list, so
  // a rename updates it and a deleted wardrobe hides the label.
  const resultMetadataTags = wardrobeName ? [`From ${wardrobeName}`] : [];

  const [stage, setStage] = useState<GenerateOutfitsStage>('loading');
  const [outfits, setOutfits] = useState<ClosetGeneratedOutfit[]>([]);
  const [selectedOutfit, setSelectedOutfit] = useState<ClosetGeneratedOutfit | null>(null);
  const [variations, setVariations] = useState<ClosetGeneratedOutfit[]>([]);
  const [error, setError] = useState<GenerationFailure | null>(null);
  const [savedOutfitIds, setSavedOutfitIds] = useState<string[]>([]);
  const [savingOutfitId, setSavingOutfitId] = useState<string | null>(null);
  const [updatingAccessoryOutfitId, setUpdatingAccessoryOutfitId] = useState<string | null>(null);
  const [weekPickerOutfit, setWeekPickerOutfit] = useState<ClosetGeneratedOutfit | null>(null);
  const [secondOpinionOutfit, setSecondOpinionOutfit] = useState<ClosetGeneratedOutfit | null>(null);
  // WP5: in-flight guards — a second paid generation must never start
  // while one is already running. The service ALSO dedups by request
  // fingerprint (GEN_CONSOLIDATION: inFlightClosetGenerations in
  // local-first-closet-service) — this hook-level guard is the first line
  // of defence and the one that makes a double-tap / StrictMode
  // double-effect visible synchronously at call time, before the first
  // await. The flags are refs, not state: the guard must be visible
  // synchronously at call time, before the first await.
  const generationInFlightRef = useRef(false);
  const variationsInFlightRef = useRef(false);
  // The last variations request, for the failure toast's Retry action —
  // a targeted retry of exactly this outfit's variations, one paid call.
  const lastVariationsRef = useRef<{ outfit: ClosetGeneratedOutfit; swapItemIds: string[] } | null>(null);
  // Client-side only — we can't un-submit an already-in-flight generation
  // request (The Wardrobe Edit, Part II.6's own explicit caveat). Cancelling
  // just stops polling for further results and tells the UI to stop
  // presenting any still-pending outfit as "on its way" — any of those that
  // happen to finish in the background are simply never surfaced.
  const [isCancelled, setIsCancelled] = useState(false);
  // GEN_CONSOLIDATION: real cancel for the in-flight generation. The
  // controller is threaded through closetService.generateOutfits /
  // generateOutfitVariations into generateOutfitsLocally, where it stops
  // new sketch jobs from starting and cancels in-flight ones (mirroring
  // Style a piece's useResultsData.generateAbortRef). An already-submitted
  // styling call still completes, but its result is discarded here and no
  // further paid image call is started.
  const generationAbortRef = useRef<AbortController | null>(null);
  const { showToast } = useToast();

  // P1 decoupling — timing key for this batch. The closet generation
  // has no requestId of its own, so the run mints one; it keys the
  // generation-timing record (submit → first recommendation displayed
  // → per-outfit illustrations → completion) for a real-device run.
  const [runId] = useState(() => `closet-${randomUuid()}`);
  const timingStartedRef = useRef(false);
  // One record per illustration terminal transition (poll, cancel, and
  // retry all funnel through sketchStatus — see the effect below).
  const prevOutfitSketchRef = useRef<Record<string, string>>({});
  const generationCompleteRecordedRef = useRef(false);

  useEffect(() => {
    void loadSavedClosetOutfits().then((saved) => setSavedOutfitIds(saved.map((item) => item.id)));
  }, []);

  /**
   * `overrideCollectionId`, when given (even `null`), replaces the
   * current wardrobe scope for this load and is adopted as the new
   * scope going forward (including for any later variations call) —
   * this is the "Try with your entire closet" recovery action on an
   * `insufficient-wardrobe` failure (see the ErrorState wiring below).
   * Omitted, it keeps whatever scope is already selected.
   */
  async function loadOutfits(overrideCollectionId?: string | null) {
    if (generationInFlightRef.current) return;
    generationInFlightRef.current = true;
    try {
      // The submit for timing purposes is the first load of this run —
      // a retry from the error screen is the same run, not a new submit.
      if (!timingStartedRef.current) {
        timingStartedRef.current = true;
        record('request-submitted', { requestId: runId });
      }
      const effectiveCollectionId = overrideCollectionId !== undefined ? overrideCollectionId : collectionId;
      setStage('loading');
      setError(null);
      setIsCancelled(false);
      const [weatherContext, settings] = await Promise.all([loadWeatherContext(), loadAppSettings()]);
      const controller = new AbortController();
      generationAbortRef.current = controller;
      const response = await closetService.generateOutfits(
        {
          formality,
          weatherContext,
          trendiness: settings.trendiness,
          fragranceVariety: settings.fragranceVariety,
          hemisphere: weatherContext?.hemisphere ?? undefined,
          region: weatherContext?.countryCode ?? undefined,
          additionalDetails,
          count: requestedCount,
          collectionId: effectiveCollectionId,
        },
        { signal: controller.signal },
      );
      // Cancelled while the call was in flight: discard the result — the
      // screen is leaving (or has left) and must not surface a late outfit.
      if (controller.signal.aborted) return;
      if (!response.success || !response.data) {
        // WP5: classify — never render the raw service message (it can
        // carry raw provider text). The screen renders the canonical
        // ErrorState from this failure.
        setError(classifyGenerationError(response.error));
        setStage('error');
        return;
      }
      setCollectionId(effectiveCollectionId);
      setOutfits(response.data.outfits);
      setStage('outfits');
      // First recommendation displayed, "state set" — the batch text
      // already returned (the single structured call is the progressive
      // unit here; it is never split). First paint is recorded by the
      // screen's own effect; the per-outfit illustrations land via the
      // poll below.
      record('recommendation-ready', {
        requestId: runId,
        detail: { point: 'ui-state-set', count: response.data.outfits.length },
      });
    } finally {
      generationInFlightRef.current = false;
    }
  }

  // Truthful progress counts: 'ready' means the illustration is
  // actually ready — a failed illustration is not ready, it is
  // retryable. (Counting non-pending here overstated the chip's
  // "N of M ready" while a sibling was still pending.)
  const readyCount = outfits.filter((o) => o.sketchStatus === 'ready').length;
  // Generating while any outfit's illustration is still pending — a
  // failed illustration alone does not keep the stop chip up (nothing
  // is in flight for it), and a retry after cancel re-arms it via
  // handleToggleAccessory clearing isCancelled below.
  const isGeneratingMore = stage === 'outfits' && !isCancelled && outfits.some((o) => o.sketchStatus === 'pending');

  function cancelRemainingGeneration() {
    setIsCancelled(true);
    // Pending illustrations stop spinning: they are marked failed
    // locally (the illustration is not coming — the user stopped it),
    // which surfaces the existing per-outfit retry instead of a
    // permanent pending panel. Completed illustrations and
    // recommendations are untouched, and the poll below stops on its
    // own once nothing is pending anymore.
    const markCancelled = (list: ClosetGeneratedOutfit[]) =>
      list.map((outfit) => (outfit.sketchStatus === 'pending' ? { ...outfit, sketchStatus: 'failed' as const } : outfit));
    setOutfits(markCancelled);
    setVariations(markCancelled);
    showToast('Stopped generating the remaining looks.');
  }

  /**
   * Real cancel for the in-flight generation (GEN_CONSOLIDATION): aborts
   * the controller threaded into the service — so no new sketch job starts
   * and in-flight sketch jobs are cancelled rather than resolved — then
   * marks any pending illustrations failed locally. Mirrors Style a
   * piece's handleCancelGeneration. The screen calls this and then
   * navigates back; the hook itself never navigates.
   */
  function handleCancelGeneration() {
    generationAbortRef.current?.abort();
    cancelRemainingGeneration();
  }

  useEffect(() => {
    void loadOutfits();
    // Initial load only — formality is fixed for the lifetime of this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function selectOutfit(outfit: ClosetGeneratedOutfit, swapItemIds: string[]) {
    if (variationsInFlightRef.current) return;
    variationsInFlightRef.current = true;
    lastVariationsRef.current = { outfit, swapItemIds };
    try {
      setSelectedOutfit(outfit);
      setStage('variations-loading');
      setError(null);
      const [weatherContext, settings] = await Promise.all([loadWeatherContext(), loadAppSettings()]);
      const controller = new AbortController();
      generationAbortRef.current = controller;
      const response = await closetService.generateOutfitVariations(
        {
          formality,
          weatherContext,
          trendiness: settings.trendiness,
          fragranceVariety: settings.fragranceVariety,
          hemisphere: weatherContext?.hemisphere ?? undefined,
          region: weatherContext?.countryCode ?? undefined,
          additionalDetails,
          baseItemIds: outfit.items.map((item) => item.id),
          swapItemIds,
          collectionId,
        },
        { signal: controller.signal },
      );
      // Cancelled while the variations call was in flight: discard the
      // result and stay on the outfits stage.
      if (controller.signal.aborted) return;
      if (!response.success || !response.data) {
        // WP5: the failure used to be swallowed — the hook set `error`
        // and returned to the outfits stage, but the screen never renders
        // `error` outside the full-error stage, so the user landed back
        // on the outfits with no explanation. Surface it as a toast with
        // a targeted retry of exactly this outfit's variations instead;
        // the valid outfits stay on screen throughout.
        const failure = classifyGenerationError(response.error);
        setStage('outfits');
        showToast(failure.message, 'error', {
          label: 'Retry',
          onPress: () => {
            const last = lastVariationsRef.current;
            if (last) void selectOutfit(last.outfit, last.swapItemIds);
          },
        });
        return;
      }
      setVariations(response.data.outfits);
      setStage('variations');
      record('recommendation-ready', {
        requestId: runId,
        detail: { point: 'ui-state-set', count: response.data.outfits.length, variations: true },
      });
    } finally {
      variationsInFlightRef.current = false;
    }
  }

  function backToOutfits() {
    setSelectedOutfit(null);
    setVariations([]);
    setError(null);
    setStage('outfits');
  }

  // Poll pending outfit sketch jobs (both base outfits and variations can have
  // in-flight sketches at once) — mirrors the sketch-status polling used for
  // tier/trip/closet-item sketches elsewhere in the app. The poll follows
  // pending state only: after a cancel the pending outfits are marked
  // failed (see cancelRemainingGeneration), so there is nothing left to
  // poll — and a retry after a cancel makes exactly that outfit pending
  // again, so it IS polled. The old isCancelled early-return blocked
  // that retry from ever resolving; the pending state is the truth now.
  useEffect(() => {
    const pendingIds = [...outfits, ...variations]
      .filter((outfit) => outfit.sketchStatus === 'pending')
      .map((outfit) => outfit.sketchJobId);

    if (pendingIds.length === 0) return;

    const interval = setInterval(async () => {
      const results = await Promise.all(
        pendingIds.map(async (jobId) => {
          const response = await closetService.getItemSketch(jobId);
          return response.success && response.data ? { jobId, ...response.data } : null;
        }),
      );
      const resultsByJobId = new Map(results.filter(Boolean).map((r) => [r!.jobId, r!]));
      if (resultsByJobId.size === 0) return;

      const applyUpdates = (list: ClosetGeneratedOutfit[]) =>
        list.map((outfit) => {
          const update = resultsByJobId.get(outfit.sketchJobId);
          if (!update || update.sketchStatus === 'pending') return outfit;
          return { ...outfit, sketchStatus: update.sketchStatus, sketchImageUrl: update.sketchImageUrl };
        });

      setOutfits(applyUpdates);
      setVariations(applyUpdates);
    }, 4000);

    return () => clearInterval(interval);
  }, [outfits, variations]);

  // ── Illustration timing: one record per terminal transition ────────────
  // The poll, cancel, and retry all funnel through sketchStatus, so a
  // single effect watching pending → ready/failed records
  // 'illustration-complete' exactly once per outfit (no records inside
  // state updaters — those must stay pure).
  useEffect(() => {
    const prev = prevOutfitSketchRef.current;
    for (const outfit of [...outfits, ...variations]) {
      const was = prev[outfit.id] ?? 'pending';
      if (was === 'pending' && (outfit.sketchStatus === 'ready' || outfit.sketchStatus === 'failed')) {
        record('illustration-complete', {
          requestId: runId,
          detail: { outfitId: outfit.id },
          outcome: outfit.sketchStatus,
        });
      }
      prev[outfit.id] = outfit.sketchStatus;
    }
  }, [outfits, variations, runId]);

  // ── Final completion: no pending illustrations left ─────────────────────
  // (the poll stops on the same condition). Records once per run and
  // persists the timing record for export from a real device.
  useEffect(() => {
    if (generationCompleteRecordedRef.current) return;
    if (stage !== 'outfits' && stage !== 'variations') return;
    const list = stage === 'variations' ? variations : outfits;
    if (list.length === 0) return;
    if (!list.every((o) => o.sketchStatus !== 'pending')) return;
    generationCompleteRecordedRef.current = true;
    const allReady = list.every((o) => o.sketchStatus === 'ready');
    record('generation-complete', { requestId: runId, outcome: allReady ? 'completed' : 'partial' });
    void persistTimings(runId);
  }, [stage, outfits, variations, runId]);

  async function handleSaveOutfit(outfit: ClosetGeneratedOutfit) {
    if (savedOutfitIds.includes(outfit.id) || savingOutfitId) return;
    setSavingOutfitId(outfit.id);
    try {
      await saveClosetOutfitToFavourites(formality, outfit);
      setSavedOutfitIds((current) => [...current, outfit.id]);
      showToast('Outfit saved to favourites.');
    } catch {
      showToast('Could not save this outfit.', 'error');
    }
    setSavingOutfitId(null);
  }

  async function handleFeedback(outfit: ClosetGeneratedOutfit, value: 'love' | 'hate') {
    // Tapping the already-selected state clears it, matching the same
    // thumbs-up/down pattern used for tier outfit feedback elsewhere.
    const nextValue = outfit.feedback === value ? null : value;

    const applyUpdate = (list: ClosetGeneratedOutfit[]) =>
      list.map((item) => (item.feedbackId === outfit.feedbackId ? { ...item, feedback: nextValue } : item));
    setOutfits(applyUpdate);
    setVariations(applyUpdate);

    const response = await closetService.setOutfitFeedback({ feedbackId: outfit.feedbackId, feedback: nextValue });
    if (!response.success) {
      // Revert on failure.
      const revert = (list: ClosetGeneratedOutfit[]) =>
        list.map((item) => (item.feedbackId === outfit.feedbackId ? { ...item, feedback: outfit.feedback } : item));
      setOutfits(revert);
      setVariations(revert);
      showToast('Could not save your feedback.', 'error');
    }
  }

  async function handleToggleAccessory(outfit: ClosetGeneratedOutfit, toggle: { includeHat?: boolean; includeBag?: boolean }) {
    if (updatingAccessoryOutfitId) return;
    const currentHasHat = outfit.items.some((item) => item.category === 'Hat');
    const currentHasBag = outfit.items.some((item) => item.category === 'Bag');

    setUpdatingAccessoryOutfitId(outfit.id);
    // An accessory toggle (and the sketch retry that funnels through
    // it) restarts generation for this outfit — a cancel that stopped
    // the batch no longer describes the state, so the stop chip
    // (isGeneratingMore) re-arms while the new sketch is pending.
    setIsCancelled(false);
    const response = await closetService.updateOutfitAccessories({
      itemIds: outfit.items.map((item) => item.id),
      title: outfit.title,
      whyItWorks: outfit.whyItWorks,
      formality,
      includeHat: toggle.includeHat ?? currentHasHat,
      includeBag: toggle.includeBag ?? currentHasBag,
    });
    setUpdatingAccessoryOutfitId(null);

    if (!response.success || !response.data) {
      showToast('Could not update this outfit.', 'error');
      return;
    }

    const updated = response.data.outfit;
    const applyUpdate = (list: ClosetGeneratedOutfit[]) =>
      list.map((item) => (item.id === outfit.id ? updated : item));
    setOutfits(applyUpdate);
    setVariations(applyUpdate);
  }

  /**
   * Targeted retry for one outfit's failed illustration — reuses
   * updateOutfitAccessories with its hat/bag state passed back unchanged
   * (a genuine no-op on item selection), since that call already
   * regenerates the sketch for exactly this outfit's own items regardless
   * of whether the selection actually changed. No new API shape, no
   * re-running the styling request, no effect on any other outfit.
   */
  function handleRetrySketch(outfit: ClosetGeneratedOutfit) {
    void handleToggleAccessory(outfit, {});
  }

  async function handleAssignToWeek(dayKey: string, dayLabel: string) {
    if (!weekPickerOutfit) return;
    try {
      await assignClosetOutfitToWeekDay(dayKey, dayLabel, formality, weekPickerOutfit);
      showToast(`Added to ${dayLabel}.`);
    } catch {
      showToast('Could not add this outfit to your week.', 'error');
    }
    setWeekPickerOutfit(null);
  }

  return {
    formality,
    requestedCount,
    runId,
    resultMetadataTags,
    wardrobeName,
    stage,
    outfits,
    selectedOutfit,
    variations,
    error,
    savedOutfitIds,
    savingOutfitId,
    updatingAccessoryOutfitId,
    weekPickerOutfit,
    setWeekPickerOutfit,
    secondOpinionOutfit,
    setSecondOpinionOutfit,
    readyCount,
    isGeneratingMore,
    isCancelled,
    cancelRemainingGeneration,
    handleCancelGeneration,
    loadOutfits,
    selectOutfit,
    backToOutfits,
    handleSaveOutfit,
    handleAssignToWeek,
    handleFeedback,
    handleToggleAccessory,
    handleRetrySketch,
  };
}
