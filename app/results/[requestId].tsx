import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { AppIcon } from '@/components/ui/app-icon';
import { SaveToClosetModal } from '@/components/closet/save-to-closet-modal';
import { LookResultCard } from '@/components/cards/look-result-card';
import { anchorClosetItemIdFrom } from '@/components/cards/look-result-card-helpers';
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
import { buildGenerationStatusLine } from '@/lib/generation-status-line';
import { radius, spacing } from '@/constants/theme';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import { useTheme } from '@/contexts/theme-context';
import type { ImmersiveViewerLook } from '@/components/ui/immersive-outfit-viewer';
import { buildViewerDetailFromRecommendation } from '@/lib/immersive-viewer-helpers';
import { buildSavedOutfitId } from '@/lib/saved-outfits-storage';
import { buildSelfieReviewHref, parseLookInput, parseVariantRequestIds, type LookRouteParams } from '@/lib/look-route';
import { LOOK_TIER_OPTIONS, type LookRecommendation } from '@/types/look-request';
import { buildSecondOpinionSubject, formatTierLabel } from '@/lib/outfit-utils';

import { MultiLookResults } from './MultiLookResults';
import { useResultsData } from './useResultsData';
import { useResultsPolling, type ResultsPollTarget } from './useResultsPolling';
import { useResultsMatchFeedback } from './useResultsMatchFeedback';
import { useResultsActions } from './useResultsActions';
import { record } from '@/lib/generation-timing';
import { useToast } from '@/components/ui/toast-provider';
import { useWardrobes } from '@/hooks/use-wardrobes';

export default function ResultDetailsScreen() {
  const { theme } = useTheme();
  const params = useLocalSearchParams<LookRouteParams & { requestId: string; swapDayTitle?: string; swapTripId?: string; swapSavedTripId?: string }>();
  const routeKey = JSON.stringify(params);
  const stableParams = useMemo(
    () => JSON.parse(routeKey) as LookRouteParams & { requestId: string; swapDayTitle?: string; swapTripId?: string; swapSavedTripId?: string },
    [routeKey],
  );

  // Multi-look branch — when the brief was created with > 1 variations of a single tier,
  // the dedicated MultiLookResults orchestrator owns generation, polling and per-slot state.
  const variantRequestIds = parseVariantRequestIds(stableParams.variantRequestIds);
  if (variantRequestIds.length > 0) {
    const inputForMulti = parseLookInput(stableParams);
    if (inputForMulti) {
      return (
        <MultiLookResults
          primaryRequestId={stableParams.requestId}
          variantRequestIds={variantRequestIds}
          parsedInput={inputForMulti}
          addAnchorToCloset={stableParams.addAnchorToCloset === 'true'}
          swapDayTitle={stableParams.swapDayTitle}
          swapTripId={stableParams.swapTripId}
          swapSavedTripId={stableParams.swapSavedTripId}
        />
      );
    }
  }

  const {
    response,
    setResponse,
    isLoading,
    setErrorMessage,
    errorFailure,
    tierGenerations,
    parsedInput,
    handleCancelGeneration,
    handleRetry,
    handleRetryWithEntireCloset,
    tierSketchStates,
    pendingSketchTiers,
    applyPollResult,
    handleRetrySketch,
  } = useResultsData(stableParams);
  const { showToast } = useToast();

  // "From <wardrobe>" provenance (C04) — the label derives from the stored
  // collectionId on the response input plus a live name lookup, so a rename
  // updates the displayed name and a deleted wardrobe hides the label;
  // membership changes never rewrite the stored outfit. The anchor note
  // marks the approved Style-a-piece exception: the starting piece may
  // come from outside the wardrobe, complements never do.
  const { getName } = useWardrobes();
  const resultMetadataTags = useMemo(() => {
    const tags: string[] = [];
    const collectionId = response?.input.collectionId;
    if (collectionId) {
      const name = getName(collectionId);
      if (name) tags.push(`From ${name}`);
    }
    if (response?.input.anchorOutsideCollection) tags.push('Starting piece outside wardrobe');
    return tags;
  }, [response?.input.collectionId, response?.input.anchorOutsideCollection, getName]);

  // Same collectionId, resolved to a display name for the generation
  // loader's muted wardrobe caption — a fresh in-session generation has it
  // on parsedInput before `response` exists at all.
  const loaderCollectionId = parsedInput?.collectionId ?? response?.input.collectionId ?? null;
  const loaderWardrobeName = loaderCollectionId ? getName(loaderCollectionId) : null;

  // Poll while any tier's sketch is still pending — P1 decoupling: the
  // gate is the illustration axis (pendingSketchTiers), NOT "every tier
  // has finished its initial fetch". A tier's illustration may complete
  // while a later tier's text is still generating, and the poll must
  // pick it up then — not after the whole batch. One entry, key is a
  // fixed sentinel since there is only ever one response here.
  const pollTargets: ResultsPollTarget[] = useMemo(() => {
    if (pendingSketchTiers.length === 0 || !response?.requestId) return [];
    return [{ key: 'main', requestId: response.requestId }];
  }, [response, pendingSketchTiers]);

  useResultsPolling({
    targets: pollTargets,
    onResult: (_key, data) => applyPollResult(data),
  });

  const {
    closetItems,
    matchMap,
    matchFeedbackMap,
    regeneratingMatches,
    handleMatchThumbsUp,
    handleMatchThumbsDown,
  } = useResultsMatchFeedback(stableParams.requestId ?? '', response);

  const {
    savedOutfitIds,
    savingTier,
    weekPickerTier,
    setWeekPickerTier,
    secondOpinionTier,
    setSecondOpinionTier,
    outfitFeedbackMap,
    handleSave,
    handleAssignToWeek,
    handleOutfitFeedback,
  } = useResultsActions({
    response,
    setResponse,
    tierGenerations,
    setErrorMessage,
  });

  const viewer = useImmersiveViewer();

  // The anchor's real description/wardrobe-id/image-url, resolved once with
  // the same fallback-through-response.input chain everywhere it's needed
  // (the viewer's look list below, and the LookResultCard JSX further down)
  // — a fresh in-session generation has it on parsedInput; a reopened/
  // historical result falls back to response.input, which the backend
  // normalizer (outfits-response-normalizers.ts) reconstructs from legacy
  // flat fields even when the anchor's real id was dropped (see
  // anchorClosetItemIdFrom's comment on closet-ref anchors specifically).
  const anchorInfo = useMemo(() => {
    const anchorUploadedImage = parsedInput?.uploadedAnchorImage ?? response?.input.uploadedAnchorImage ?? null;
    return {
      description: parsedInput?.anchorItemDescription ?? response?.input.anchorItemDescription,
      closetItemId: anchorClosetItemIdFrom(anchorUploadedImage),
      imageUrl: anchorUploadedImage?.publicUrl ?? parsedInput?.anchorImage?.uri ?? response?.input.anchorImage?.uri ?? null,
    };
  }, [parsedInput, response]);

  // Every ready tier on this screen, as one swipeable collection for the
  // Immersive Outfit Viewer (DESIGN.md's "Immersive Outfit Viewer" section)
  // — built once here (not per-card) since a card only knows about itself,
  // not its siblings. The garment breakdown itself is no longer duplicated
  // into the viewer's own sheet (see lib/immersive-viewer-helpers.ts) —
  // "Outfit details" from the viewer dismisses back onto the matching
  // LookResultCard right here instead. Actions reuse this screen's
  // existing save/week/second-opinion handlers verbatim.
  const viewerLooks: ImmersiveViewerLook[] = useMemo(() => {
    if (!response) return [];
    const readyRecommendations = response.recommendations.filter(
      (r): r is LookRecommendation & { sketchImageUrl: string } => r.sketchStatus === 'ready' && Boolean(r.sketchImageUrl),
    );
    return readyRecommendations.map((recommendation) => {
      const isSaved = savedOutfitIds.includes(
        buildSavedOutfitId(response.requestId, recommendation.tier, tierGenerations[recommendation.tier] ?? 0),
      );
      return {
        id: recommendation.tier,
        imageUrl: recommendation.sketchImageUrl,
        accessibilityLabel: recommendation.title,
        detail: buildViewerDetailFromRecommendation(recommendation),
        actions: [
          { key: 'save', label: isSaved ? 'Saved' : 'Save outfit', icon: 'bookmark' as const, onPress: () => void handleSave(recommendation.tier) },
          { key: 'add-to-week', label: 'Add to week', icon: 'calendar' as const, onPress: () => setWeekPickerTier(recommendation.tier) },
          { key: 'second-opinion', label: 'Second opinion', icon: 'chat' as const, onPress: () => setSecondOpinionTier(recommendation.tier) },
        ],
      };
    });
  }, [response, savedOutfitIds, tierGenerations, handleSave, setWeekPickerTier, setSecondOpinionTier]);

  // Closet-add modal: shown during loading when user ticked "save to closet" in the form.
  // Results are gated behind closetModalResolved so the user can fill the form in parallel.
  const shouldOfferClosetAdd = stableParams.addAnchorToCloset === 'true';
  const [closetModalVisible, setClosetModalVisible] = useState(shouldOfferClosetAdd);
  const [closetModalResolved, setClosetModalResolved] = useState(!shouldOfferClosetAdd);
  const [anchorAddedToCloset, setAnchorAddedToCloset] = useState(false);

  function handleClosetModalClose() {
    setClosetModalVisible(false);
    setClosetModalResolved(true);
  }

  const [addToClosetModalVisible, setAddToClosetModalVisible] = useState(false);

  // First recommendation displayed, first paint — the "state set"
  // timestamp is recorded by the hook when it sets the response; this
  // effect records the paint side, after the commit that first renders
  // a card (the loader has unmounted by then), once per screen
  // instance. "State set" ≠ "pixels on screen": report both.
  const firstPaintRecordedRef = useRef(false);
  useEffect(() => {
    if (firstPaintRecordedRef.current) return;
    if (!response || !closetModalResolved) return;
    firstPaintRecordedRef.current = true;
    record('recommendation-ready', {
      requestId: response.requestId,
      tier: response.recommendations[0]?.tier ?? 'casual',
      detail: { point: 'ui-first-paint' },
    });
  }, [response, closetModalResolved]);

  if (isLoading || !closetModalResolved) {
    // Canonical generation presentation (GEN_CONSOLIDATION): the single-tier
    // gate renders the shared GenerationLoader, not the generic LoadingState
    // — the same Orbit, typography, positioning, wit, and Cancel placement
    // as MultiLookResults' gate. The status line is built by the canonical
    // buildGenerationStatusLine helper (one line; no "1 of 1").
    const totalTiers = parsedInput?.selectedTiers.length ?? 1;
    return (
      <AppScreen>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <GenerationLoader
            status={buildGenerationStatusLine({ totalLooks: totalTiers, currentLook: 1 })}
            wardrobeName={loaderWardrobeName}
          />
          {parsedInput ? (
            <View style={{ alignItems: 'center', marginTop: spacing.md }}>
              <PrimaryButton variant="secondary" size="compact" label="Cancel generation" onPress={() => void handleCancelGeneration()} />
            </View>
          ) : null}
        </View>
        <SaveToClosetModal
          visible={closetModalVisible}
          uploadedImage={parsedInput?.uploadedAnchorImage ?? null}
          onClose={handleClosetModalClose}
          onSaved={() => { setAnchorAddedToCloset(true); handleClosetModalClose(); }}
          loadingContext
        />
      </AppScreen>
    );
  }

  if (!response) {
    // WP5: the classified failure drives the canonical ErrorState — the
    // title names the failure kind, Try again is the primary action, and
    // the secondary action is the meaningful recovery (Settings for a
    // missing key, history otherwise). No separate Retry button below it.
    return (
      <AppScreen>
        <ErrorState
          title={errorFailure?.title ?? 'Result not found'}
          message={errorFailure?.message ?? 'The app could not load outfit results for this request.'}
          actionLabel={errorFailure?.needsApiKey ? 'Open Settings' : 'Go to history'}
          actionHref={errorFailure?.needsApiKey ? '/settings' : '/(app)/history'}
          onRetry={errorFailure?.kind === 'insufficient-wardrobe' ? handleRetryWithEntireCloset : handleRetry}
          retryLabel={errorFailure?.kind === 'insufficient-wardrobe' ? 'Try with your entire closet' : undefined}
        />
      </AppScreen>
    );
  }

  return (
    <AppScreen scrollable avoidsKeyboard={false}>
      <View style={{ gap: spacing.xl, paddingBottom: spacing.xl }}>
        {/* Minimal back-only header — lead with the result, not a summary
            of the request the user just submitted (DESIGN.md's "Lead with
            the result" rule). Each tier below already carries its own
            title/occasion via LookResultCardView; nothing here repeats it. */}
        <ScreenHeader showBack />
        {(() => {
          const upload = parsedInput?.uploadedAnchorImage ?? null;
          const canAdd =
            upload !== null &&
            upload.storageProvider !== 'closet-ref' &&
            !shouldOfferClosetAdd &&
            !anchorAddedToCloset;
          if (!canAdd) return null;
          return (
            <PressableScale
              scaleOnPress={false}
              accessibilityRole="button"
              accessibilityLabel="Add item to closet"
              onPress={() => setAddToClosetModalVisible(true)}
              style={{
                alignItems: 'center',
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
                borderRadius: radius.sm,
                borderWidth: 1,
                flexDirection: 'row',
                gap: spacing.sm,
                justifyContent: 'center',
                minHeight: 48,
                paddingHorizontal: spacing.md,
              }}>
              <View style={{ position: 'relative' }}>
                <AppIcon color={theme.colors.text} name="shirt" size={18} />
                <View style={{ alignItems: 'center', backgroundColor: theme.colors.text, borderRadius: radius.pill, height: 11, justifyContent: 'center', position: 'absolute', right: -3, top: -3, width: 11 }}>
                  <AppIcon color={theme.colors.background} name="add" size={8} />
                </View>
              </View>
              <AppText>Add item to closet</AppText>
            </PressableScale>
          );
        })()}
        {LOOK_TIER_OPTIONS.filter((tier) => response.input.selectedTiers.includes(tier)).map((tier) => {
          const recommendation = response.recommendations.find((r) => r.tier === tier);
          if (!recommendation) {
            // Tier is still being generated — show a loading placeholder with
            // real progress (N of M tiers ready), not a fabricated percentage.
            return (
              <LoadingState
                key={tier}
                label={formatTierLabel(tier)}
                progress={{ current: response.recommendations.length, total: response.input.selectedTiers.length }}
              />
            );
          }
          return (
            <LookResultCard
              key={`${recommendation.tier}-${tierGenerations[recommendation.tier] ?? 0}`}
              recommendation={recommendation}
              metadataTags={resultMetadataTags}
              isSaved={savedOutfitIds.includes(buildSavedOutfitId(response.requestId, recommendation.tier, tierGenerations[recommendation.tier] ?? 0))}
              isSaving={savingTier === recommendation.tier}
              onSave={() => void handleSave(recommendation.tier)}
              onAddToWeek={() => setWeekPickerTier(recommendation.tier)}
              onSecondOpinion={() => setSecondOpinionTier(recommendation.tier)}
              pendingTitle="Illustrating your look."
              onRetrySketch={
                tierSketchStates[recommendation.tier] === 'failed' || tierSketchStates[recommendation.tier] === 'cancelled'
                  ? async () => {
                      const ok = await handleRetrySketch(recommendation.tier);
                      if (!ok) showToast('Could not retry this illustration.', 'error');
                    }
                  : undefined
              }
              onViewImage={() => {
                const index = viewerLooks.findIndex((look) => look.id === recommendation.tier);
                // Every ready tier on THIS screen already renders its own
                // full LookResultCard right here — "Outfit details" from
                // the viewer should dismiss back onto whichever one is
                // currently showing, never push a duplicate (DESIGN.md's
                // "Bidirectional navigation").
                if (index >= 0) viewer.open({ looks: viewerLooks, initialIndex: index, openedFromLookIds: viewerLooks.map((look) => look.id) });
              }}
              outfitFeedback={outfitFeedbackMap[recommendation.tier] ?? null}
              onOutfitFeedback={(thumb) => void handleOutfitFeedback(recommendation.tier, thumb)}
              onMatchThumbsUp={(suggestion, itemId) => handleMatchThumbsUp(recommendation.tier, suggestion, itemId, recommendation.title)}
              onMatchThumbsDown={(suggestion, itemId) => handleMatchThumbsDown(recommendation.tier, suggestion, itemId, recommendation.title)}
              matchFeedbackMap={matchFeedbackMap}
              regeneratingMatches={regeneratingMatches}
              closetItems={closetItems}
              matchMap={matchMap}
              anchorDescription={anchorInfo.description}
              anchorImageUrl={anchorInfo.imageUrl}
              anchorClosetItemId={anchorInfo.closetItemId}
              detailHref={buildSelfieReviewHref(
                response.requestId,
                recommendation,
                anchorInfo.description,
              )}
            />
          );
        })}
      </View>
      <WeekPickerModal
        visible={Boolean(weekPickerTier)}
        onClose={() => setWeekPickerTier(null)}
        onSelectDay={handleAssignToWeek}
      />
      {secondOpinionTier && response ? (
        <StylistChooserModal
          visible
          subject={buildSecondOpinionSubject(response.recommendations.find((r) => r.tier === secondOpinionTier)!)}
          onClose={() => setSecondOpinionTier(null)}
        />
      ) : null}
      <SaveToClosetModal
        visible={addToClosetModalVisible}
        uploadedImage={parsedInput?.uploadedAnchorImage ?? null}
        onClose={() => setAddToClosetModalVisible(false)}
        onSaved={() => { setAnchorAddedToCloset(true); setAddToClosetModalVisible(false); }}
      />
    </AppScreen>
  );
}
