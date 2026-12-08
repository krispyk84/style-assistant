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
import { performSaveOutfit, performAssignToWeek, performOutfitFeedback } from './result-actions';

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
    const recommendation = response.recommendations.find((r) => r.tier === tier);
    const summary = recommendation ? buildSummary(recommendation) : null;
    setSlots((prev) =>
      prev.map((slot, idx) =>
        idx === index ? { ...slot, isLoading: false, response, summary } : slot,
      ),
    );
    return summary;
  }

  const generationRunRef = useRef(false);
  useEffect(() => {
    if (generationRunRef.current) return;
    generationRunRef.current = true;
    const abortController = new AbortController();

    (async () => {
      const priorSummaries: VariationSummary[] = [];
      for (let i = 0; i < allRequestIds.length; i += 1) {
        if (abortController.signal.aborted) return;
        const requestId = allRequestIds[i]!;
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
  const pollTargets: ResultsPollTarget[] = useMemo(
    () =>
      slots
        .filter((slot) => slot.response?.recommendations.some((r) => r.sketchStatus === 'pending'))
        .map((slot) => ({ key: slot.requestId, requestId: slot.requestId })),
    [slots],
  );
  useResultsPolling({
    targets: pollTargets,
    onResult: (key, data) => {
      setSlots((prev) => prev.map((s) => (s.requestId === key ? { ...s, response: data } : s)));
    },
  });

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
        map[piece.display_name] = findBestClosetMatch(piece, closetItems, undefined);
      }
      result[slot.requestId] = map;
    }
    return result;
  }, [slots, closetItems, tier]);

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
        prev.map((s, idx) => (idx === index ? { ...s, isLoading: true, errorFailure: null } : s)),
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
          prev.map((s, i) => (i === idx ? { ...s, isLoading: true, errorFailure: null } : s)),
        );
        const summary = await generateSlot(idx, slot.requestId, undefined, priorSummaries);
        if (summary) priorSummaries.push(summary);
      } finally {
        slotRetryInFlightRef.current.delete(idx);
      }
    }
  }

  // ── Initial loading gate (closet modal + at least one slot in flight) ──────
  const allLoading = slots.every((s) => s.isLoading);
  if ((allLoading && !slots[0]?.response) || !closetModalResolved) {
    return (
      <AppScreen>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <LoadingState label={totalLooks === 1 ? 'Creating your look.' : 'Creating your looks.'} />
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
                ? 'Waiting for looks to finish…'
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
                <LoadingState label="Creating your look." progress={{ current: index, total: totalLooks }} />
              </View>
            );
          }
          if (!slot.response || slot.errorFailure) {
            // WP5: no bordered error card, no raw service text — plain
            // copy and a per-slot Try again for exactly this look.
            return (
              <View key={slot.requestId} style={{ gap: spacing.sm }}>
                {totalLooks > 1 ? (
                  <AppText variant="eyebrow" style={{ color: themeCtx.colors.mutedText }}>
                    Look {index + 1} of {totalLooks}
                  </AppText>
                ) : null}
                <AppText variant="secondaryBody" tone="muted">
                  {slot.errorFailure?.message ?? 'This look could not be generated.'}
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
                isSaved={savedOutfitIds.includes(savedId)}
                isSaving={savingRequestId === slot.requestId}
                onSave={() => void handleSave(slot)}
                onAddToWeek={() => setWeekPickerRequestId(slot.requestId)}
                onSecondOpinion={() => setSecondOpinionRequestId(slot.requestId)}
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
