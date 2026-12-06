import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { LookResultCard } from '@/components/cards/look-result-card';
import { anchorClosetItemIdFrom, buildLabeledPieces } from '@/components/cards/look-result-card-helpers';
import { LookRequestReviewCard } from '@/components/cards/look-request-review-card';
import { SaveToClosetModal } from '@/components/closet/save-to-closet-modal';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { PrimaryButton } from '@/components/ui/primary-button';
import { ScreenHeader } from '@/components/ui/screen-header';
import { StylistChooserModal } from '@/components/second-opinion/stylist-chooser-modal';
import { WeekPickerModal } from '@/components/week/week-picker-modal';
import { spacing, theme } from '@/constants/theme';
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
import { STYLISTS } from '@/lib/stylists';
import { useResultsPolling, type ResultsPollTarget } from './useResultsPolling';
import { performSaveOutfit, performAssignToWeek, performOutfitFeedback } from './result-actions';

type SlotState = {
  requestId: string;
  response: GenerateOutfitsResponse | null;
  isLoading: boolean;
  isRegenerating: boolean;
  errorMessage: string | null;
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
      errorMessage: null,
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
        const variantContext = totalLooks > 1
          ? { index: i + 1, total: totalLooks, previousVariations: [...priorSummaries] }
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
          { signal: abortController.signal },
        );
        if (abortController.signal.aborted) return;

        if (!serviceResponse.success || !serviceResponse.data) {
          setSlots((prev) =>
            prev.map((slot, idx) =>
              idx === i
                ? { ...slot, isLoading: false, errorMessage: serviceResponse.error?.message ?? 'Failed to generate this look.' }
                : slot,
            ),
          );
          continue;
        }

        const response = serviceResponse.data;
        const recommendation = response.recommendations.find((r) => r.tier === tier);
        const summary = recommendation ? buildSummary(recommendation) : null;
        if (summary) priorSummaries.push(summary);
        setSlots((prev) =>
          prev.map((slot, idx) =>
            idx === i
              ? { ...slot, isLoading: false, response, summary }
              : slot,
          ),
        );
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
  // here shares the same tier.
  const viewerLooks: ImmersiveViewerLook[] = useMemo(() => {
    return slots
      .filter((slot) => {
        const recommendation = slot.response?.recommendations.find((r) => r.tier === tier);
        return recommendation?.sketchStatus === 'ready' && Boolean(recommendation.sketchImageUrl);
      })
      .map((slot) => {
        const recommendation = slot.response!.recommendations.find((r) => r.tier === tier)!;
        const labeledPieces = buildLabeledPieces(recommendation, closetItems, matchMaps[slot.requestId], parsedInput.anchorItemDescription, anchorClosetItemId);
        return {
          id: slot.requestId,
          imageUrl: recommendation.sketchImageUrl!,
          accessibilityLabel: recommendation.title,
          detail: buildViewerDetailFromRecommendation(recommendation, labeledPieces, {
            anchorImageUrl,
            stylistName: stylist?.name ?? null,
          }),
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
  }, [slots, tier, closetItems, matchMaps, parsedInput, savedOutfitIds, stylist, anchorClosetItemId, anchorImageUrl]);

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
    return (
      <AppScreen>
        <ErrorState
          title="Result not found"
          message={slots[0]?.errorMessage ?? 'The app could not generate outfits for this request.'}
          actionLabel="Go to history"
          actionHref="/(app)/history"
        />
      </AppScreen>
    );
  }

  const reviewResponse = slots[0]?.response;
  const reviewInput = reviewResponse?.input ?? parsedInput;

  return (
    <AppScreen scrollable avoidsKeyboard={false}>
      <View style={{ gap: spacing.xl, paddingBottom: spacing.xl }}>
        <ScreenHeader title="Outfit Results" showBack />
        <View style={{ gap: spacing.xs }}>
          <AppText variant="heroSmall">{stylist ? `${stylist.name}'s Looks` : 'Your Looks'}</AppText>
          <AppText tone="muted">
            {totalLooks} distinct styling directions built from the same starting piece.
          </AppText>
        </View>
        <LookRequestReviewCard
          input={reviewInput}
          hideInfoBox
          recommendations={reviewResponse?.recommendations}
        />

        {slots.map((slot, index) => {
          if (slot.isLoading) {
            return (
              <View key={slot.requestId} style={{ gap: spacing.sm }}>
                <AppText variant="eyebrow" style={{ color: themeCtx.colors.mutedText, letterSpacing: 1.6 }}>
                  Look {index + 1} of {totalLooks}
                </AppText>
                <LoadingState label="Creating your look." progress={{ current: index, total: totalLooks }} />
              </View>
            );
          }
          if (!slot.response || slot.errorMessage) {
            return (
              <View key={slot.requestId} style={{ gap: spacing.sm }}>
                <AppText variant="eyebrow" style={{ color: themeCtx.colors.mutedText, letterSpacing: 1.6 }}>
                  Look {index + 1} of {totalLooks}
                </AppText>
                <View
                  style={{
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    borderRadius: 24,
                    borderWidth: 1,
                    gap: spacing.sm,
                    padding: spacing.lg,
                  }}>
                  <AppText>{slot.errorMessage ?? 'This look could not be generated.'}</AppText>
                </View>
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
              <AppText variant="eyebrow" style={{ color: themeCtx.colors.mutedText, letterSpacing: 1.6 }}>
                Look {index + 1} of {totalLooks}
              </AppText>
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
                  if (viewerIndex >= 0) viewer.open({ looks: viewerLooks, initialIndex: viewerIndex });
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
