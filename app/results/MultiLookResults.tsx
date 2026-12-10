import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { LookResultCard } from '@/components/cards/look-result-card';
import { anchorClosetItemIdFrom } from '@/components/cards/look-result-card-helpers';
import { SaveToClosetModal } from '@/components/closet/save-to-closet-modal';
import { AppIcon } from '@/components/ui/app-icon';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { ErrorState } from '@/components/ui/error-state';
import { GenerationLoader } from '@/components/ui/generation-loader';
import { LoadingState } from '@/components/ui/loading-state';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { ScreenHeader } from '@/components/ui/screen-header';
import { StylistChooserModal } from '@/components/second-opinion/stylist-chooser-modal';
import { WeekPickerModal } from '@/components/week/week-picker-modal';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import type { ImmersiveViewerLook } from '@/components/ui/immersive-outfit-viewer';
import { buildViewerDetailFromRecommendation } from '@/lib/immersive-viewer-helpers';
import { useTrendiness } from '@/hooks/use-trendiness';
import { useMatchSensitivity } from '@/hooks/use-match-sensitivity';
import { useWardrobes } from '@/hooks/use-wardrobes';
import { closetService } from '@/services/closet';
import { findBestClosetMatch } from '@/lib/closet-match';
import { buildSavedOutfitId, loadSavedOutfits } from '@/lib/saved-outfits-storage';
import { loadRecommendationFeedback } from '@/lib/recommendation-feedback-storage';
import { buildSelfieReviewHref } from '@/lib/look-route';
import { tripDaySwapFlow } from '@/lib/trip-day-swap-flow';
import { buildTripResultsHref } from '@/lib/trip-route';
import { outfitsService } from '@/services/outfits';
import type { GenerateOutfitsResponse, VariationSummary } from '@/types/api';
import type { ClosetItem } from '@/types/closet';
import { record, persistTimings } from '@/lib/generation-timing';
import { buildGenerationStatusLine } from '@/lib/generation-status-line';
import {
  applySketchStateToRecommendation,
  initialSketchState,
  isSketchTerminal,
  ORPHANED_SKETCH_MESSAGE,
  type SketchJobState,
} from './sketch-state';
import {
  normalizePiece,
  type CreateLookInput,
  type LookRecommendation,
  type LookTierSlug,
  type OutfitPiece,
} from '@/types/look-request';
import { useToast } from '@/components/ui/toast-provider';
import { buildSecondOpinionSubject } from '@/lib/outfit-utils';
import { classifyGenerationError, type GenerationFailure } from '@/lib/generation-errors';
import { STYLISTS } from '@/lib/stylists';
import { useResultsPolling, type ResultsPollTarget } from './useResultsPolling';
import { performSaveOutfit, performAssignToWeek, performOutfitFeedback, SAVED_TO_FAVOURITES_MESSAGE } from './result-actions';

type SlotState = {
  requestId: string;
  response: GenerateOutfitsResponse | null;
  isLoading: boolean;
  isRegenerating: boolean;
  /** WP5: the classified failure for this slot — never the raw service message. */
  errorFailure: GenerationFailure | null;
  /** Summary of this slot's recommendation — populated once generation completes. */
  summary: VariationSummary | null;
  tierGeneration: number;
  // ── P1 decoupling: the illustration axis, independent of the
  // recommendation axis above. A slot's recommendation can be Ready
  // (response present) while its illustration is still queued /
  // generating; a failed/cancelled illustration never invalidates the
  // recommendation, and a failed recommendation never starts one.
  // sketchState is the orchestration truth (poll targets, wording,
  // terminal detection); the response's own sketchStatus is the display
  // truth the card reads, kept in sync on every transition below.
  /** The registry jobId for this slot's illustration (null until the recommendation lands). */
  sketchJobId: string | null;
  sketchState: SketchJobState;
  /** A per-illustration retry is in flight — ref-guarded against double-tap (see handleRetrySketch). */
  sketchRetrying: boolean;
  /** True when the user cancelled this slot before its recommendation arrived — not a failure. */
  cancelled: boolean;
};

type MultiLookResultsProps = {
  primaryRequestId: string;
  variantRequestIds: string[];
  parsedInput: CreateLookInput;
  addAnchorToCloset: boolean;
  /** Set only when reached via a trip day's "Swap outfit" action — shows a "Use for [Day]" action on each look instead of requiring Save + a separate assignment step. */
  swapDayTitle?: string;
  swapTripId?: string;
  /** Present only if the trip is already saved to the backend — MUST be passed back to buildTripResultsHref on return (see handleUseForTripDay) so useTripResultsData's reload reads the same DB-backed source trip-results loaded from originally, not a stale local-AsyncStorage snapshot. */
  swapSavedTripId?: string;
};

function buildSummary(recommendation: LookRecommendation): VariationSummary {
  return {
    title: recommendation.title,
    stylingDirection: recommendation.stylingDirection,
    keyPieces: recommendation.keyPieces.map((piece) => normalizePiece(piece).display_name),
    shoes: recommendation.shoes.map((piece) => normalizePiece(piece).display_name),
    accessories: recommendation.accessories.map((piece) => normalizePiece(piece).display_name),
  };
}

export function MultiLookResults({
  primaryRequestId,
  variantRequestIds,
  parsedInput,
  addAnchorToCloset,
  swapDayTitle,
  swapTripId,
  swapSavedTripId,
}: MultiLookResultsProps) {
  const trendiness = useTrendiness();
  const { showToast } = useToast();
  const { theme: themeCtx } = useTheme();
  const sensitivity = useMatchSensitivity();

  // "From <wardrobe>" provenance (C04) — per slot, from that slot's stored
  // response input, with a live name lookup (same rename/delete semantics
  // as the single-look screen).
  const { getName } = useWardrobes();
  function tagsForSlot(slot: SlotState): string[] {
    const tags: string[] = [];
    const collectionId = slot.response?.input.collectionId;
    if (collectionId) {
      const name = getName(collectionId);
      if (name) tags.push(`From ${name}`);
    }
    if (slot.response?.input.anchorOutsideCollection) tags.push('Starting piece outside wardrobe');
    return tags;
  }

  // Single tier — guaranteed by the form gate, but defensively fall back to the first selected tier.
  const tier: LookTierSlug = parsedInput.selectedTiers[0] ?? 'casual';
  const totalLooks = 1 + variantRequestIds.length;

  // ── Slots ───────────────────────────────────────────────────────────────────
  const allRequestIds = useMemo(() => [primaryRequestId, ...variantRequestIds], [primaryRequestId, variantRequestIds]);
  const [slots, setSlots] = useState<SlotState[]>(() =>
    allRequestIds.map((requestId) => ({
      requestId,
      response: null,
      isLoading: true,
      isRegenerating: false,
      errorFailure: null,
      summary: null,
      tierGeneration: 0,
      sketchJobId: null,
      sketchState: 'not-started',
      sketchRetrying: false,
      cancelled: false,
    })),
  );

  // ── Save state, week-picker, feedback, second-opinion ──────────────────────
  const [savedOutfitIds, setSavedOutfitIds] = useState<string[]>([]);
  const [savingRequestId, setSavingRequestId] = useState<string | null>(null);
  const [weekPickerRequestId, setWeekPickerRequestId] = useState<string | null>(null);
  const [secondOpinionRequestId, setSecondOpinionRequestId] = useState<string | null>(null);
  const [feedbackMap, setFeedbackMap] = useState<Partial<Record<string, 'love' | 'hate'>>>({});

  // ── Compare mode (CP06) — pick exactly 2 ready looks to compare side by
  // side on /compare. Selection is capped at 2 and order matters: the first
  // selected look renders on the left. Only a slot whose illustration is
  // ready can be compared — the pair of illustrations IS the comparison.
  const [compareMode, setCompareMode] = useState(false);
  const [compareSelectedIds, setCompareSelectedIds] = useState<string[]>([]);

  function isComparableSlot(slot: SlotState): boolean {
    const recommendation = slot.response?.recommendations.find((r) => r.tier === tier);
    return Boolean(recommendation && recommendation.sketchStatus === 'ready' && recommendation.sketchImageUrl);
  }
  const comparableCount = slots.filter(isComparableSlot).length;
  // No entry for a single look (nothing to compare) or for a trip-day swap
  // (the swap flow's own "Use for [Day]" is the choice there; Compare's
  // Save / Add-to-week actions don't apply to it).
  const canCompare = totalLooks > 1 && !swapDayTitle;

  function toggleCompareSelect(requestId: string) {
    setCompareSelectedIds((prev) => {
      if (prev.includes(requestId)) return prev.filter((id) => id !== requestId);
      if (prev.length >= 2) return prev;
      return [...prev, requestId];
    });
  }

  function cancelCompare() {
    setCompareMode(false);
    setCompareSelectedIds([]);
  }

  function handleCompare() {
    if (compareSelectedIds.length !== 2) return;
    const [a, b] = compareSelectedIds;
    cancelCompare();
    router.push({ pathname: '/compare', params: { a: a!, b: b!, tier } });
  }

  // The per-slot selection row rendered above a card while compare mode is
  // on. Ready slots toggle; slots still generating (no response yet, or a
  // response whose illustration is still rendering) say so and can't be
  // picked yet; failed slots render nothing — a failed generation's Try
  // again owns its row, and a failed sketch's Retry sketch owns it
  // (CP06b: a pending sketch used to vanish silently here).
  function renderCompareSelectRow(slot: SlotState) {
    if (!isComparableSlot(slot)) {
      if (slot.isLoading) {
        return (
          <AppText variant="metadata" tone="muted">Still generating — can't compare yet.</AppText>
        );
      }
      const recommendation = slot.response?.recommendations.find((r) => r.tier === tier);
      if (recommendation?.sketchStatus === 'pending') {
        return (
          <AppText variant="metadata" tone="muted">Still generating — can't compare yet.</AppText>
        );
      }
      return null;
    }
    const position = compareSelectedIds.indexOf(slot.requestId);
    const selected = position >= 0;
    return (
      <PressableScale
        scaleOnPress={false}
        accessibilityRole="button"
        accessibilityLabel={selected ? `Look selected for comparison, position ${position + 1}` : 'Select this look to compare'}
        onPress={() => toggleCompareSelect(slot.requestId)}
        style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.xs }}>
        <AppIcon
          color={selected ? themeCtx.colors.text : themeCtx.colors.mutedText}
          name={selected ? 'check-circle' : 'circle'}
          size={20}
        />
        <AppText variant="label">
          {selected ? `Selected · Look ${position + 1}` : 'Select to compare'}
        </AppText>
      </PressableScale>
    );
  }

  // ── Closet items (shared across all variations) ────────────────────────────
  const [closetItems, setClosetItems] = useState<ClosetItem[]>([]);
  useEffect(() => {
    void closetService.getItems().then((r) => {
      if (r.success && r.data) setClosetItems(r.data.items);
    });
  }, []);

  // ── Closet-add modal: shown during loading when user opted to save anchor ──
  const [closetModalVisible, setClosetModalVisible] = useState(addAnchorToCloset);
  const [closetModalResolved, setClosetModalResolved] = useState(!addAnchorToCloset);
  const [anchorAddedToCloset, setAnchorAddedToCloset] = useState(false);

  function handleClosetModalClose() {
    setClosetModalVisible(false);
    setClosetModalResolved(true);
  }

  // ── Load saved + feedback state for these requestIds on mount ───────────────
  useEffect(() => {
    let isMounted = true;
    (async () => {
      const [savedOutfits, allFeedback] = await Promise.all([
        loadSavedOutfits(),
        loadRecommendationFeedback(),
      ]);
      if (!isMounted) return;
      setSavedOutfitIds(savedOutfits.map((item) => item.id));
      const idSet = new Set(allRequestIds);
      const map: Record<string, 'love' | 'hate'> = {};
      for (const f of allFeedback) {
        if (idSet.has(f.requestId) && (f.thumb === 'love' || f.thumb === 'hate')) {
          map[f.requestId] = f.thumb;
        }
      }
      setFeedbackMap(map);
    })();
    return () => {
      isMounted = false;
    };
  }, [allRequestIds]);

  // ── Sequential generation with previousVariations carry-forward ────────────
  // WP5: the per-slot generation is its own function so a failed slot can be
  // retried on its own — one paid call for exactly that look, with the
  // summaries of the looks that already succeeded carried forward so the
  // retry stays distinct from them.
  // The tier's recommendation for a response (every slot here shares
  // the one tier) — the single place the lookup lives, so the card,
  // the compare gate, the viewer list, and the sketch-state transitions
  // below all agree on which recommendation a slot owns.
  function recommendationOf(response: GenerateOutfitsResponse | null) {
    return response?.recommendations.find((r) => r.tier === tier);
  }

  // Applies a landed recommendation to its slot and records the
  // first-recommendation-displayed "state set" timestamp (the setState
  // that renders the card; first paint is recorded separately by the
  // effect below — "state set" ≠ "pixels on screen"). Shared by the
  // fresh-generation path and the persisted-result adoption path, so
  // both land in exactly the same state shape.
  function applyLandedResponse(index: number, response: GenerateOutfitsResponse, source: 'generated' | 'persisted'): VariationSummary | null {
    const recommendation = recommendationOf(response);
    const summary = recommendation ? buildSummary(recommendation) : null;
    const sketchState = initialSketchState(recommendation?.sketchStatus);
    record('recommendation-ready', {
      requestId: response.requestId,
      tier,
      slotIndex: index,
      detail: { point: 'ui-state-set', source },
    });
    setSlots((prev) =>
      prev.map((slot, idx) =>
        idx === index
          ? {
              ...slot,
              isLoading: false,
              response,
              summary,
              sketchJobId: recommendation?.sketchJobId ?? null,
              sketchState,
              cancelled: false,
            }
          : slot,
      ),
    );
    return summary;
  }

  async function generateSlot(
    index: number,
    requestId: string,
    signal: AbortSignal | undefined,
    priorSummaries: VariationSummary[],
  ): Promise<VariationSummary | null> {
    const variantContext =
      totalLooks > 1
        ? { index: index + 1, total: totalLooks, previousVariations: [...priorSummaries] }
        : undefined;

    const serviceResponse = await outfitsService.generateOutfits(
      {
        ...parsedInput,
        requestId,
        selectedTiers: [tier],
        generateOnlyTier: tier,
        trendiness,
        variantContext,
        hemisphere: parsedInput.weatherContext?.hemisphere ?? undefined,
        region: parsedInput.weatherContext?.countryCode ?? undefined,
      },
      signal ? { signal } : undefined,
    );
    if (signal?.aborted) return null;

    if (!serviceResponse.success || !serviceResponse.data) {
      // Classify — never render the raw service message. The slot keeps its
      // own failure with a per-slot Try again below.
      setSlots((prev) =>
        prev.map((slot, idx) =>
          idx === index
            ? { ...slot, isLoading: false, errorFailure: classifyGenerationError(serviceResponse.error) }
            : slot,
        ),
      );
      return null;
    }

    const response = serviceResponse.data;
    // P1 decoupling: the service call now returns as soon as the
    // recommendation is Ready (text + persistence); the illustration
    // runs concurrently through the registry and lands via the poll
    // below. The card renders now, with the pending panel in the image
    // canvas — it does not wait for the sketch.
    return applyLandedResponse(index, response, 'generated');
  }

  const generationRunRef = useRef(false);
  // Held so the Cancel affordance can abort the same sequential run
  // the mount effect started (the text chain and, through the service,
  // its sketch jobs).
  const generationAbortRef = useRef<AbortController | null>(null);
  useEffect(() => {
    if (generationRunRef.current) return;
    generationRunRef.current = true;
    const abortController = new AbortController();
    generationAbortRef.current = abortController;

    (async () => {
      const priorSummaries: VariationSummary[] = [];
      for (let i = 0; i < allRequestIds.length; i += 1) {
        if (abortController.signal.aborted) return;
        const requestId = allRequestIds[i]!;
        // No auto-regeneration on revisit: a persisted recommendation
        // for this slot is adopted as-is instead of re-spending a paid
        // styling request. A fresh submit has no persisted row (the
        // form mints a new requestId per submit), so this read is a
        // fast local no-op on the normal path.
        const persisted = await outfitsService.getOutfitResult(requestId).catch(() => null);
        if (abortController.signal.aborted) return;
        if (persisted?.success && persisted.data && recommendationOf(persisted.data)) {
          const summary = applyLandedResponse(i, persisted.data, 'persisted');
          if (summary) priorSummaries.push(summary);
          continue;
        }
        // Fresh submit — the mount is the submit for timing purposes
        // (the form tap itself is one navigation-push earlier; the
        // results mount is the first place this screen can observe it
        // exactly once per submit, guarded by generationRunRef above).
        // Only the first slot records it: a partial resume (slot 0
        // adopted, slot 1 fresh) is not a new submit.
        if (i === 0) record('request-submitted', { requestId });
        const summary = await generateSlot(i, requestId, abortController.signal, priorSummaries);
        if (summary) priorSummaries.push(summary);
      }
    })();

    return () => abortController.abort();
    // allRequestIds is stable across renders (memoised on the input list). trendiness/parsedInput
    // are intentionally captured at first run — re-generating mid-screen would be confusing UX.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Sketch polling: poll each pending slot every 4s ────────────────────────
  // Shared with the single-response results screen (useResultsPolling.ts) —
  // this component's own key IS its requestId, one target per pending slot.
  // Targets derive from the illustration axis (sketchState), not from the
  // persisted row: a cancelled slot's row still reads 'pending' (cancel
  // marks the registry only), so deriving from the row would poll a dead
  // job forever. The poll picks sketches up via the per-sketch DB writes;
  // the onResult merge below never overwrites a terminal illustration
  // state (a tick that started before a cancel must not resurrect it).
  const pollTargets: ResultsPollTarget[] = useMemo(
    () =>
      slots
        .filter((slot) => slot.response && !isSketchTerminal(slot.sketchState))
        .map((slot) => ({ key: slot.requestId, requestId: slot.requestId })),
    [slots],
  );
  useResultsPolling({
    targets: pollTargets,
    onResult: (key, data) => {
      setSlots((prev) =>
        prev.map((s) => {
          if (s.requestId !== key) return s;
          // A tick that started before a cancel/retry must not clobber
          // the newer terminal state this slot has since reached.
          if (isSketchTerminal(s.sketchState)) return s;
          const recommendation = recommendationOf(data);
          const nextState = initialSketchState(recommendation?.sketchStatus);
          return {
            ...s,
            response: data,
            sketchJobId: recommendation?.sketchJobId ?? s.sketchJobId,
            sketchState: nextState === 'ready' || nextState === 'failed' ? nextState : s.sketchState,
          };
        }),
      );
    },
  });

  // ── Illustration timing: one record per terminal transition ────────────
  // The poll, the orphan check, and cancel all funnel through
  // sketchState, so a single effect watching non-terminal → terminal
  // transitions records 'illustration-complete' exactly once per slot
  // (no records inside state updaters — those must stay pure).
  const prevSketchStatesRef = useRef<Record<string, SketchJobState>>({});
  useEffect(() => {
    const prev = prevSketchStatesRef.current;
    slots.forEach((slot, index) => {
      const was = prev[slot.requestId] ?? 'not-started';
      if (!isSketchTerminal(was) && isSketchTerminal(slot.sketchState)) {
        record('illustration-complete', {
          requestId: slot.requestId,
          tier,
          slotIndex: index,
          outcome: slot.sketchState,
        });
      }
      prev[slot.requestId] = slot.sketchState;
    });
  }, [slots, tier]);

  // Applies one registry read for a slot's sketch job: terminal states
  // land on the slot (response + sketchState together, so the card, the
  // compare gate, and the poll targets all agree); a still-pending job
  // changes nothing. Never overwrites a terminal state the slot has
  // since reached (cancel/retry raced this read). The illustration
  // timing effect above records the transition.
  function applyRegistrySketchState(
    requestId: string,
    sketch: { sketchStatus: 'pending' | 'ready' | 'failed' | 'cancelled'; sketchImageUrl: string | null; sketchErrorMessage?: string },
  ) {
    if (sketch.sketchStatus === 'pending') return;
    const nextState: SketchJobState = sketch.sketchStatus;
    setSlots((prev) =>
      prev.map((s) => {
        if (s.requestId !== requestId || isSketchTerminal(s.sketchState) || !s.response) return s;
        const rec = recommendationOf(s.response);
        if (!rec) return s;
        const updated = applySketchStateToRecommendation(
          { ...rec, sketchImageUrl: sketch.sketchImageUrl ?? rec.sketchImageUrl, sketchErrorMessage: sketch.sketchErrorMessage ?? rec.sketchErrorMessage },
          nextState,
        );
        return {
          ...s,
          sketchState: nextState,
          response: { ...s.response, recommendations: s.response.recommendations.map((r) => (r.tier === tier ? updated : r)) },
        };
      }),
    );
  }

  // ── Orphaned-sketch check (one shot per jobId) ───────────────────────────
  // The registry is session-lived: after an app restart a persisted
  // 'pending' sketch has no live job and will never complete. A single
  // getOutfitSketch read per pending job detects that (NOT_FOUND) and
  // surfaces the retry affordance instead of spinning forever. During
  // a live generation the entry always exists, so this is a no-op there.
  // Skipped silently when the service has no getOutfitSketch (backend
  // fallback / mocks without the method).
  const orphanCheckedJobIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    for (const slot of slots) {
      const jobId = slot.sketchJobId;
      if (!jobId || isSketchTerminal(slot.sketchState)) continue;
      if (orphanCheckedJobIdsRef.current.has(jobId)) continue;
      orphanCheckedJobIdsRef.current.add(jobId);
      void outfitsService.getOutfitSketch?.(jobId).then((result) => {
        if (!result) return;
        if (!result.success) {
          // No live registry entry — the persisted 'pending' sketch is
          // orphaned and will never complete; retry is the recovery.
          if (result.error?.code === 'NOT_FOUND') {
            applyRegistrySketchState(slot.requestId, { sketchStatus: 'failed', sketchImageUrl: null, sketchErrorMessage: ORPHANED_SKETCH_MESSAGE });
          }
          return;
        }
        if (result.data) applyRegistrySketchState(slot.requestId, result.data);
      });
    }
  }, [slots, tier]);

  // ── First recommendation displayed, first paint ────────────────────────
  // The "state set" timestamp is recorded in applyLandedResponse; this
  // effect records the paint side — it runs after the commit that first
  // renders slot 0's card (the full-screen loader has unmounted by
  // then), once per screen instance. "State set" ≠ "pixels on screen":
  // report both.
  const firstPaintRecordedRef = useRef(false);
  useEffect(() => {
    if (firstPaintRecordedRef.current) return;
    if (!slots[0]?.response || !closetModalResolved) return;
    firstPaintRecordedRef.current = true;
    record('recommendation-ready', {
      requestId: primaryRequestId,
      tier,
      slotIndex: 0,
      detail: { point: 'ui-first-paint' },
    });
  }, [slots, closetModalResolved, primaryRequestId, tier]);

  // ── Final completion: every slot terminal on both axes ──────────────────
  // (recommendation arrived, failed, or cancelled before arrival; the
  // illustration ready, failed, or cancelled) and the poll targets
  // empty. Records once per screen instance and persists the timing
  // record for export from a real device.
  const generationCompleteRecordedRef = useRef(false);
  const allTerminal = slots.every(
    (s) => !s.isLoading && (s.errorFailure !== null || s.cancelled || (s.response !== null && isSketchTerminal(s.sketchState))),
  );
  useEffect(() => {
    if (generationCompleteRecordedRef.current || !allTerminal) return;
    generationCompleteRecordedRef.current = true;
    const allReady = slots.every((s) => s.response !== null && s.sketchState === 'ready');
    record('generation-complete', { requestId: primaryRequestId, tier, outcome: allReady ? 'completed' : 'partial' });
    for (const slot of slots) void persistTimings(slot.requestId);
  }, [allTerminal, slots, primaryRequestId, tier]);

  // ── Per-slot match lookup (initial deterministic match; rematch via thumbs-down deferred) ──
  const matchMaps = useMemo(() => {
    const result: Record<string, Record<string, ClosetItem | null>> = {};
    for (const slot of slots) {
      if (!slot.response || !closetItems.length) {
        result[slot.requestId] = {};
        continue;
      }
      const recommendation = slot.response.recommendations.find((r) => r.tier === tier);
      if (!recommendation) {
        result[slot.requestId] = {};
        continue;
      }
      const pieces: OutfitPiece[] = [
        ...recommendation.keyPieces,
        ...recommendation.shoes,
        ...recommendation.accessories,
      ].map((p) => normalizePiece(p));
      const map: Record<string, ClosetItem | null> = {};
      for (const piece of pieces) {
        map[piece.display_name] = findBestClosetMatch(piece, closetItems, undefined, sensitivity);
      }
      result[slot.requestId] = map;
    }
    return result;
  }, [slots, closetItems, tier, sensitivity]);

  const viewer = useImmersiveViewer();

  // Set only by the "Ask a Stylist" flow — the original structured-form flow
  // never sets stylistId, so this always falls through to the original
  // generic heading there. Computed here (not just where it's shown) so the
  // viewerLooks memo below can attribute the stylist's note correctly too.
  const stylist = parsedInput.stylistId ? STYLISTS.find((s) => s.id === parsedInput.stylistId) : null;

  // A fresh, in-session generation — always has the real uploaded-image
  // record (unlike a reopened historical result), so no response.input
  // fallback is needed here the way [requestId].tsx's own anchorInfo has.
  const anchorClosetItemId = anchorClosetItemIdFrom(parsedInput.uploadedAnchorImage);
  const anchorImageUrl = parsedInput.uploadedAnchorImage?.publicUrl ?? parsedInput.anchorImage?.uri ?? null;

  // Every ready slot, as one swipeable collection for the Immersive Outfit
  // Viewer (DESIGN.md's "Immersive Outfit Viewer" section) — mirrors
  // [requestId].tsx's own viewerLooks, keyed by requestId since every slot
  // here shares the same tier. Every slot already renders its own full
  // LookResultCard right here too, so "Outfit details" from the viewer
  // dismisses back onto it rather than pushing a duplicate screen.
  const viewerLooks: ImmersiveViewerLook[] = useMemo(() => {
    return slots
      .filter((slot) => {
        const recommendation = slot.response?.recommendations.find((r) => r.tier === tier);
        return recommendation?.sketchStatus === 'ready' && Boolean(recommendation.sketchImageUrl);
      })
      .map((slot) => {
        const recommendation = slot.response!.recommendations.find((r) => r.tier === tier)!;
        return {
          id: slot.requestId,
          imageUrl: recommendation.sketchImageUrl!,
          accessibilityLabel: recommendation.title,
          detail: buildViewerDetailFromRecommendation(recommendation, { stylistName: stylist?.name ?? null }),
          actions: [
            {
              key: 'save',
              label: savedOutfitIds.includes(buildSavedOutfitId(slot.requestId, tier, slot.tierGeneration)) ? 'Saved' : 'Save outfit',
              icon: 'bookmark' as const,
              onPress: () => void handleSave(slot),
            },
            { key: 'add-to-week', label: 'Add to week', icon: 'calendar' as const, onPress: () => setWeekPickerRequestId(slot.requestId) },
            { key: 'second-opinion', label: 'Second opinion', icon: 'chat' as const, onPress: () => setSecondOpinionRequestId(slot.requestId) },
          ],
        };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots, tier, savedOutfitIds, stylist]);

  // ── Handlers ───────────────────────────────────────────────────────────────
  // Save/assign/feedback bodies are shared with the single-response results
  // screen (result-actions.ts) — each was byte-for-byte identical to
  // useResultsActions.ts's equivalent except for which identity (tier vs
  // requestId) it resolves state from; this component still owns resolving
  // its own slot/recommendation and its own state shape (savedOutfitIds,
  // savingRequestId, feedbackMap), same as before.
  async function handleSave(slot: SlotState) {
    if (!slot.response) return;
    const recommendation = slot.response.recommendations.find((r) => r.tier === tier);
    if (!recommendation) return;
    await performSaveOutfit({
      requestId: slot.requestId,
      tier,
      tierGeneration: slot.tierGeneration,
      input: slot.response.input,
      recommendation,
      savedOutfitIds,
      setSaving: (isSaving) => setSavingRequestId(isSaving ? slot.requestId : null),
      onSaved: (savedOutfitId) => setSavedOutfitIds((prev) => [...prev, savedOutfitId]),
      showToast,
      savedMessage: SAVED_TO_FAVOURITES_MESSAGE,
    });
  }

  async function handleAssignToWeek(dayKey: string, dayLabel: string) {
    if (!weekPickerRequestId) return;
    const slot = slots.find((s) => s.requestId === weekPickerRequestId);
    if (!slot?.response) return;
    const recommendation = slot.response.recommendations.find((r) => r.tier === tier);
    if (!recommendation) return;
    await performAssignToWeek({
      dayKey,
      dayLabel,
      requestId: slot.requestId,
      tier,
      input: slot.response.input,
      recommendation,
      showToast,
    });
    setWeekPickerRequestId(null);
  }

  // "Use for [Day]" — hands the chosen look back to trip-results via
  // tripDaySwapFlow (the listener was already registered by
  // useTripResultsActions.ts's handleSwapOutfit before this screen's launch)
  // and pops the stack straight back to it, however many screens deep this
  // sub-journey went (the swap's own form screen + this results screen).
  // swapSavedTripId MUST be included here — omitting it would make trip-
  // results' reload effect see savedTripId flip to undefined and fall back
  // to a stale local-AsyncStorage read instead of the DB-backed trip it
  // actually loaded from, making every already-generated day look like it
  // needs a brand new sketch.
  //
  // emit() is awaited BEFORE navigating: the listener's persistDay write is
  // a real network call, and trip-results' own reload effect re-fetches the
  // whole trip the moment this dismissTo lands — racing an un-awaited write
  // against that reload meant the reload could win, showing pre-swap data
  // for the ENTIRE day list (not just the swapped day), which read as
  // already-ready days suddenly needing a fresh sketch again.
  const usingForTripDayRef = useRef(false);
  async function handleUseForTripDay(slot: SlotState) {
    if (!slot.response || !swapTripId || usingForTripDayRef.current) return;
    const recommendation = slot.response.recommendations.find((r) => r.tier === tier);
    if (!recommendation) return;
    usingForTripDayRef.current = true;
    await tripDaySwapFlow.emit(recommendation, tier);
    router.dismissTo(buildTripResultsHref({ tripId: swapTripId, savedTripId: swapSavedTripId }));
  }

  async function handleOutfitFeedback(slot: SlotState, thumb: 'love' | 'hate') {
    if (!slot.response) return;
    const recommendation = slot.response.recommendations.find((r) => r.tier === tier);
    if (!recommendation) return;
    await performOutfitFeedback({
      key: slot.requestId,
      requestId: slot.requestId,
      tier,
      recommendationTitle: recommendation.title,
      thumb,
      currentFeedback: feedbackMap[slot.requestId],
      setFeedbackMap,
      showToast,
    });
  }

  // ── Targeted slot retries (WP5) ──────────────────────────────────────────
  // A failed slot retries on its own — one paid call for exactly that look.
  // The guard is a ref, not state: a double-tap on "Try again" must not
  // start a second call for the same slot before the first one's loading
  // state has re-rendered the button away.
  const slotRetryInFlightRef = useRef<Set<number>>(new Set());

  function successfulSummaries(exceptIndex?: number): VariationSummary[] {
    return slots
      .filter((s, idx) => idx !== exceptIndex && s.summary)
      .map((s) => s.summary!);
  }

  async function handleRetrySlot(index: number) {
    const slot = slots[index];
    if (!slot || slot.isLoading || slotRetryInFlightRef.current.has(index)) return;
    slotRetryInFlightRef.current.add(index);
    try {
      setSlots((prev) =>
        prev.map((s, idx) => (idx === index ? { ...s, isLoading: true, errorFailure: null, cancelled: false } : s)),
      );
      await generateSlot(index, slot.requestId, undefined, successfulSummaries(index));
    } finally {
      slotRetryInFlightRef.current.delete(index);
    }
  }

  async function handleRetryAllFailed() {
    const failedIndexes = slots
      .map((slot, idx) => ({ slot, idx }))
      .filter(({ slot, idx }) => !slot.response && !slot.isLoading && !slotRetryInFlightRef.current.has(idx));
    if (failedIndexes.length === 0) return;
    const priorSummaries = successfulSummaries();
    for (const { idx, slot } of failedIndexes) {
      slotRetryInFlightRef.current.add(idx);
      try {
        setSlots((prev) =>
          prev.map((s, i) => (i === idx ? { ...s, isLoading: true, errorFailure: null, cancelled: false } : s)),
        );
        const summary = await generateSlot(idx, slot.requestId, undefined, priorSummaries);
        if (summary) priorSummaries.push(summary);
      } finally {
        slotRetryInFlightRef.current.delete(idx);
      }
    }
  }

  // ── Cancellation + per-illustration retry (P1 decoupling) ──────────────
  // Cancellation aborts outstanding work while preserving completed
  // results: the sequential text chain stops, outstanding sketch jobs
  // are cancelled via the service, and completed looks stay on screen
  // with their illustrations. Only when nothing has completed at all
  // does Cancel leave the screen (there is nothing to preserve).
  const cancelInFlightRef = useRef(false);

  async function handleCancelGeneration() {
    if (cancelInFlightRef.current) return;
    cancelInFlightRef.current = true;
    try {
      // Stops the sequential text chain; the in-flight generateOutfits
      // call's abort also cancels that request's sketch jobs in the
      // service. Slots whose recommendations already landed keep their
      // own sketch jobs running unless cancelled below.
      generationAbortRef.current?.abort();
      let anyResponse = false;
      for (const slot of slots) {
        if (slot.response) anyResponse = true;
        if (!slot.response) {
          // Still waiting on its text call — the abort above stopped it.
          // It renders as cancelled (not failed) with its own Try again.
          if (slot.isLoading) {
            setSlots((prev) =>
              prev.map((s) => (s.requestId === slot.requestId ? { ...s, isLoading: false, cancelled: true } : s)),
            );
          }
          continue;
        }
        if (isSketchTerminal(slot.sketchState) || !slot.sketchJobId) continue;
        const jobId = slot.sketchJobId;
        const cancelledResult = await outfitsService.cancelOutfitSketches?.(slot.requestId).catch(() => null);
        const cancelledByService =
          cancelledResult?.success && cancelledResult.data ? cancelledResult.data.cancelledJobIds.includes(jobId) : false;
        if (cancelledByService) {
          applyRegistrySketchState(slot.requestId, { sketchStatus: 'cancelled', sketchImageUrl: null });
          continue;
        }
        // The abort above may itself have cancelled this slot's job
        // (in-flight request) — re-read the registry so the UI marks
        // exactly what actually stopped, and still picks up a job that
        // finished in the meantime. A job that is still running keeps
        // polling: the service could not (or does not) cancel it.
        const sketch = await outfitsService.getOutfitSketch?.(jobId).catch(() => null);
        if (sketch?.success && sketch.data) applyRegistrySketchState(slot.requestId, sketch.data);      }
      if (!anyResponse) {
        router.back();
        return;
      }
      showToast('Stopped generating the remaining looks.');
    } finally {
      cancelInFlightRef.current = false;
    }
  }

  // Retries ONLY one failed/cancelled illustration — a single
  // generateTierSketchLocally re-run for that recommendation (cached
  // anchor description / subject brief / headshot are reused, no new
  // styling request, no new vision call). The guard is a per-slot
  // state flag, not just the ref: a double-tap must not start a second
  // sketch for the same slot before the first one's pending state has
  // re-rendered the retry away.
  const sketchRetryInFlightRef = useRef<Set<string>>(new Set());

  async function handleRetrySketch(index: number) {
    const slot = slots[index];
    if (!slot || !slot.response || sketchRetryInFlightRef.current.has(slot.requestId)) return;
    if (slot.sketchState !== 'failed' && slot.sketchState !== 'cancelled') return;
    sketchRetryInFlightRef.current.add(slot.requestId);
    try {
      setSlots((prev) =>
        prev.map((s, idx) => (idx === index ? { ...s, sketchRetrying: true } : s)),
      );
      const result = await outfitsService.retryOutfitSketch?.(slot.requestId, tier);
      if (!result?.success || !result.data) {
        showToast('Could not retry this illustration.', 'error');
        return;
      }
      record('illustration-initiated', { requestId: slot.requestId, tier, slotIndex: index });
      const jobId = result.data.jobId;
      setSlots((prev) =>
        prev.map((s, idx) => {
          if (idx !== index || !s.response) return s;
          const rec = recommendationOf(s.response);
          if (!rec) return s;
          return {
            ...s,
            sketchRetrying: false,
            sketchJobId: jobId,
            sketchState: 'queued',
            response: {
              ...s.response,
              recommendations: s.response.recommendations.map((r) =>
                r.tier === tier ? { ...r, sketchStatus: 'pending' as const, sketchImageUrl: null, sketchErrorMessage: null } : r,
              ),
            },
          };
        }),
      );
    } finally {
      sketchRetryInFlightRef.current.delete(slot.requestId);
      setSlots((prev) => prev.map((s, idx) => (idx === index ? { ...s, sketchRetrying: false } : s)));
    }
  }

  // ── Initial loading gate (closet modal + at least one slot in flight) ──────
  // The gate leaves the moment the FIRST slot's recommendation is Ready
  // (its service call now returns after text + persistence, illustration
  // pending) — the loader never waits for an illustration, and there is
  // no minimum display duration. Progress wording is real counts only:
  // which look's text is generating, and how many recommendations are
  // already in.
  const allLoading = slots.every((s) => s.isLoading);
  const readyCount = slots.filter((s) => s.response !== null).length;
  const pendingSketchCount = slots.filter((s) => !isSketchTerminal(s.sketchState) && s.response !== null).length;
  const generationInProgress = slots.some((s) => s.isLoading || (s.response !== null && !isSketchTerminal(s.sketchState)));
  const firstLoadingIndex = slots.findIndex((s) => s.isLoading);
  if ((allLoading && !slots[0]?.response) || !closetModalResolved) {
    return (
      <AppScreen>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <GenerationLoader
            status={buildGenerationStatusLine({ totalLooks, currentLook: firstLoadingIndex + 1 })}
            wardrobeName={parsedInput.collectionId ? getName(parsedInput.collectionId) : null}
          />
          <View style={{ alignItems: 'center', marginTop: spacing.md }}>
            <PrimaryButton variant="secondary" size="compact" label="Cancel generation" onPress={() => void handleCancelGeneration()} />
          </View>
        </View>
        <SaveToClosetModal
          visible={closetModalVisible}
          uploadedImage={parsedInput.uploadedAnchorImage ?? null}
          onClose={handleClosetModalClose}
          onSaved={() => {
            setAnchorAddedToCloset(true);
            handleClosetModalClose();
          }}
          loadingContext
        />
      </AppScreen>
    );
  }

  if (slots.every((s) => !s.response && !s.isLoading)) {
    // WP5: the all-failed state is the classified failure of the first slot
    // (every slot failed the same way in practice), with Try again
    // re-running just the failed slots — one paid call each, never a
    // duplicate — and the meaningful secondary recovery (Settings for a
    // missing key, history otherwise).
    const firstFailure = slots[0]?.errorFailure;
    return (
      <AppScreen>
        <ErrorState
          title={firstFailure?.title ?? 'Result not found'}
          message={firstFailure?.message ?? 'The app could not generate outfits for this request.'}
          actionLabel={firstFailure?.needsApiKey ? 'Open Settings' : 'Go to history'}
          actionHref={firstFailure?.needsApiKey ? '/settings' : '/(app)/history'}
          onRetry={() => void handleRetryAllFailed()}
        />
      </AppScreen>
    );
  }

  return (
    <AppScreen
      scrollable
      avoidsKeyboard={false}
      footer={
        compareMode ? (
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.md }}>
            <AppText variant="label" style={{ flex: 1 }}>
              {`${compareSelectedIds.length} of 2 selected`}
            </AppText>
            <PrimaryButton variant="secondary" size="compact" label="Cancel" onPress={cancelCompare} />
            <PrimaryButton
              variant="primary"
              size="compact"
              label="Compare"
              disabled={compareSelectedIds.length !== 2}
              onPress={handleCompare}
            />
          </View>
        ) : undefined
      }>
      <View style={{ gap: spacing.xl, paddingBottom: spacing.xl }}>
        {/* Minimal back-only header — lead with the result, not a summary
            of the request the user just submitted (DESIGN.md's "Lead with
            the result" rule). A "Look N of M" label still distinguishes
            multiple alternatives when there are any — see each branch
            below — but nothing repeats the generation inputs here. */}
        <ScreenHeader showBack />

        {/* While any look is still generating (text or illustration),
            one truthful status line — real counts only — with the Stop
            affordance beside it. It disappears the moment everything is
            terminal; it never claims progress the state does not show. */}
        {generationInProgress ? (
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.md }}>
            <AppText variant="metadata" tone="muted" style={{ flex: 1 }}>
              {`${readyCount} of ${totalLooks} looks ready${pendingSketchCount > 0 ? ` · ${pendingSketchCount} illustration${pendingSketchCount === 1 ? '' : 's'} remaining` : ''}`}
            </AppText>
            <PrimaryButton variant="secondary" size="compact" label="Stop generating" onPress={() => void handleCancelGeneration()} />
          </View>
        ) : null}

        {/* Compare entry (CP06) — only when there is more than one look
            and this isn't a trip-day swap. Disabled until at least 2 looks
            are ready; the caption says why. */}
        {canCompare && !compareMode ? (
          <View style={{ gap: spacing.sm }}>
            <PrimaryButton
              variant="secondary"
              size="compact"
              label="Compare looks"
              disabled={comparableCount < 2}
              onPress={() => setCompareMode(true)}
            />
            <AppText variant="metadata" tone="muted">
              {comparableCount < 2
                ? `${comparableCount} of ${totalLooks} illustrations ready.`
                : 'Pick any 2 ready looks to compare side by side.'}
            </AppText>
          </View>
        ) : null}

        {slots.map((slot, index) => {
          if (slot.isLoading) {
            return (
              <View key={slot.requestId} style={{ gap: spacing.sm }}>
                {compareMode ? renderCompareSelectRow(slot) : null}
                {totalLooks > 1 ? (
                  <AppText variant="eyebrow" style={{ color: themeCtx.colors.mutedText }}>
                    Look {index + 1} of {totalLooks}
                  </AppText>
                ) : null}
                <LoadingState
                  label={totalLooks === 1 ? 'Creating your look.' : `Creating look ${index + 1} of ${totalLooks}.`}
                  progress={{ current: readyCount, total: totalLooks }}
                />
              </View>
            );
          }
          if (!slot.response || slot.errorFailure) {
            // WP5: no bordered error card, no raw service text — plain
            // copy and a per-slot Try again for exactly this look. A
            // slot cancelled before its recommendation arrived is not a
            // failure — it says so, and the same Try again is the
            // explicit re-run (one paid call for exactly this look).
            return (
              <View key={slot.requestId} style={{ gap: spacing.sm }}>
                {totalLooks > 1 ? (
                  <AppText variant="eyebrow" style={{ color: themeCtx.colors.mutedText }}>
                    Look {index + 1} of {totalLooks}
                  </AppText>
                ) : null}
                <AppText variant="secondaryBody" tone="muted">
                  {slot.cancelled
                    ? 'This look was cancelled.'
                    : (slot.errorFailure?.message ?? 'This look could not be generated.')}
                </AppText>
                <PrimaryButton label="Try again" variant="secondary" onPress={() => void handleRetrySlot(index)} />
              </View>
            );
          }

          const recommendation = slot.response.recommendations.find((r) => r.tier === tier);
          if (!recommendation) {
            return (
              <View key={slot.requestId} style={{ gap: spacing.sm }}>
                <AppText tone="muted">Look {index + 1} of {totalLooks} returned no recommendation.</AppText>
              </View>
            );
          }
          const savedId = buildSavedOutfitId(slot.requestId, tier, slot.tierGeneration);
          return (
            <View key={slot.requestId} style={{ gap: spacing.sm }}>
              {compareMode ? renderCompareSelectRow(slot) : null}
              {totalLooks > 1 ? (
                <AppText variant="eyebrow" style={{ color: themeCtx.colors.mutedText }}>
                  Look {index + 1} of {totalLooks}
                </AppText>
              ) : null}
              <LookResultCard
                recommendation={recommendation}
                metadataTags={tagsForSlot(slot)}
                isSaved={savedOutfitIds.includes(savedId)}
                isSaving={savingRequestId === slot.requestId}
                onSave={() => void handleSave(slot)}
                onAddToWeek={() => setWeekPickerRequestId(slot.requestId)}
                onSecondOpinion={() => setSecondOpinionRequestId(slot.requestId)}
                pendingTitle="Illustrating your look."
                onRetrySketch={
                  slot.sketchState === 'failed' || slot.sketchState === 'cancelled'
                    ? () => void handleRetrySketch(index)
                    : undefined
                }
                outfitFeedback={feedbackMap[slot.requestId] ?? null}
                onOutfitFeedback={(thumb) => void handleOutfitFeedback(slot, thumb)}
                closetItems={closetItems}
                matchMap={matchMaps[slot.requestId]}
                anchorDescription={parsedInput.anchorItemDescription}
                anchorImageUrl={anchorImageUrl}
                anchorClosetItemId={anchorClosetItemId}
                stylistName={stylist?.name ?? null}
                detailHref={buildSelfieReviewHref(slot.requestId, recommendation, parsedInput.anchorItemDescription)}
                swapDayTitle={swapDayTitle}
                onUseForTripDay={swapDayTitle ? () => void handleUseForTripDay(slot) : undefined}
                onViewImage={() => {
                  const viewerIndex = viewerLooks.findIndex((look) => look.id === slot.requestId);
                  if (viewerIndex >= 0) viewer.open({ looks: viewerLooks, initialIndex: viewerIndex, openedFromLookIds: viewerLooks.map((look) => look.id) });
                }}
              />
            </View>
          );
        })}
      </View>

      <WeekPickerModal
        visible={Boolean(weekPickerRequestId)}
        onClose={() => setWeekPickerRequestId(null)}
        onSelectDay={handleAssignToWeek}
      />
      {secondOpinionRequestId
        ? (() => {
            const slot = slots.find((s) => s.requestId === secondOpinionRequestId);
            const recommendation = slot?.response?.recommendations.find((r) => r.tier === tier);
            if (!recommendation) return null;
            return (
              <StylistChooserModal
                visible
                subject={buildSecondOpinionSubject(recommendation)}
                onClose={() => setSecondOpinionRequestId(null)}
              />
            );
          })()
        : null}
      <SaveToClosetModal
        visible={closetModalVisible}
        uploadedImage={parsedInput.uploadedAnchorImage ?? null}
        onClose={handleClosetModalClose}
        onSaved={() => {
          setAnchorAddedToCloset(true);
          handleClosetModalClose();
        }}
      />
    </AppScreen>
  );
}
