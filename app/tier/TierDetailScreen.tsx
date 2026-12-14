import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { anchorClosetItemIdFrom } from '@/components/cards/look-result-card-helpers';
import { LookResultCard } from '@/components/cards/look-result-card';
import { LooksGalleryItemMenu } from '@/components/cards/looks-gallery-item-menu';
import { AppIcon } from '@/components/ui/app-icon';
import { PressableScale } from '@/components/ui/pressable-scale';
import type { ImmersiveViewerLook } from '@/components/ui/immersive-outfit-viewer';
import { StylistChooserModal } from '@/components/second-opinion/stylist-chooser-modal';
import { AppScreen } from '@/components/ui/app-screen';
import { ErrorState } from '@/components/ui/error-state';
import { ScreenHeader } from '@/components/ui/screen-header';
import { spacing } from '@/constants/theme';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import { useTheme } from '@/contexts/theme-context';
import { trackClosetMatchThumbDown, trackClosetMatchThumbUp } from '@/lib/analytics';
import { buildViewerDetailFromRecommendation } from '@/lib/immersive-viewer-helpers';
import { SAVED_TO_FAVOURITES_LABEL, SAVE_TO_FAVOURITES_LABEL, parseLookDetailContext } from '@/lib/look-detail-actions';
import { buildOutfitHeadline, buildSecondOpinionSubject } from '@/lib/outfit-utils';
import { buildSelfieReviewHref } from '@/lib/look-route';
import type { LookTierSlug } from '@/types/look-request';
import { useTierDetailActions } from './useTierDetailActions';
import { useTierDetailData } from './useTierDetailData';
import { useTierDetailLookActions } from './useTierDetailLookActions';
import { useTierDetailMatching } from './useTierDetailMatching';

// ── Screen ─────────────────────────────────────────────────────────────────────
//
// Reached from Week's calendar (an already-planned outfit) — the same
// canonical Outfit Details presentation every other outfit surface uses
// (DESIGN.md's "The Anatomy of a Look"/"Canonical Outfit Details"), not a
// separate visual system. No Save/Add-to-week actions here (the outfit is
// already planned); Second Opinion, preference feedback, and the selfie
// review all reuse LookResultCardView's own built-in handling of them.
//
// Project Swiss Package 07 (D04, #60): when opened from a Looks collection
// the route carries a detail context (lib/look-detail-actions.ts), and the
// screen adds that state's actions through existing seams — a History look
// gets "Save to favourites" via LookResultCardView's `onSave`; a favourite
// gets a header overflow (ScreenHeader's `rightAction`) holding "Remove
// from favourites", presented through the Looks gallery's own contextual
// menu (deferred action, destructive styling) and confirmed natively.
// Week and Home pass no context, so they see exactly what they saw before.
// Planner actions are never wired here (O-2 / Round 7).

export function TierDetailScreen() {
  const { stableParams, requestInput, matchedTier, liveRecommendation, closetItems } = useTierDetailData();

  const {
    matchMap,
    matchFeedbackMap,
    regeneratingMatches,
    handleMatchThumbsUp,
    handleMatchThumbsDown,
  } = useTierDetailMatching({
    requestId: stableParams.requestId ?? '',
    tier: stableParams.tier ?? '',
    liveRecommendation,
    closetItems,
  });

  const {
    secondOpinionVisible,
    setSecondOpinionVisible,
    outfitFeedback,
    handleOutfitFeedback,
  } = useTierDetailActions({
    requestId: stableParams.requestId,
    liveRecommendation,
    requestInput,
  });

  const viewer = useImmersiveViewer();
  const { theme } = useTheme();
  const tierSlug = stableParams.tier ?? '';
  const detailContext = useMemo(() => parseLookDetailContext(stableParams), [stableParams]);
  const editorialTitle = liveRecommendation ? buildOutfitHeadline(liveRecommendation) : '';
  const lookActions = useTierDetailLookActions({
    context: detailContext,
    requestId: stableParams.requestId,
    tier: liveRecommendation?.tier ?? (stableParams.tier as LookTierSlug | undefined),
    input: requestInput,
    recommendation: liveRecommendation,
    lookTitle: editorialTitle,
  });
  const [overflowOpen, setOverflowOpen] = useState(false);
  const anchorUploadedImage = requestInput?.uploadedAnchorImage ?? null;
  const anchorImageUrl = anchorUploadedImage?.publicUrl ?? requestInput?.anchorImage?.uri ?? null;
  const anchorClosetItemId = anchorClosetItemIdFrom(anchorUploadedImage);

  // A single-look session — unlike Results/MultiLookResults, Tier Detail
  // has no sibling alternatives to swipe between, just this one already-
  // planned outfit. "Outfit details" from the viewer dismisses back onto
  // this exact screen rather than pushing a duplicate (openedFromLookIds).
  const viewerLooks: ImmersiveViewerLook[] = useMemo(() => {
    if (!liveRecommendation?.sketchImageUrl) return [];
    return [{
      id: tierSlug,
      imageUrl: liveRecommendation.sketchImageUrl,
      accessibilityLabel: liveRecommendation.title,
      detail: buildViewerDetailFromRecommendation(liveRecommendation),
      actions: [
        { key: 'second-opinion', label: 'Second opinion', icon: 'chat' as const, onPress: () => setSecondOpinionVisible(true) },
      ],
    }];
  }, [liveRecommendation, tierSlug, setSecondOpinionVisible]);

  // Early return placed after all hook calls to satisfy Rules of Hooks
  if (!matchedTier || !liveRecommendation) {
    console.warn(
      '[TierDetailScreen] early return:',
      JSON.stringify({ tier: stableParams.tier, hasMatchedTier: Boolean(matchedTier), hasLiveRecommendation: Boolean(liveRecommendation), hasTitle: Boolean(stableParams.recommendationTitle) }),
    );
    return (
      <AppScreen>
        <ErrorState
          title="Tier not found"
          message="Open tier details from a generated look so the route carries the selected recommendation."
          actionLabel="Create a look"
          actionHref="/create-look"
        />
      </AppScreen>
    );
  }

  return (
    <AppScreen scrollable avoidsKeyboard={false}>
      <View style={{ gap: spacing.lg, paddingBottom: spacing.xl }}>
        {/* Minimal back-only header — the tier label and "best for" context
            render once, in the card's own metadata line below, rather than
            repeated here too (DESIGN.md's "Editorial Copywriting"). */}
        <ScreenHeader
          showBack
          rightAction={
            lookActions.overflow.length ? (
              <PressableScale
                scaleOnPress={false}
                accessibilityRole="button"
                accessibilityLabel="More actions"
                hitSlop={12}
                onPress={() => setOverflowOpen(true)}>
                <AppIcon color={theme.colors.text} name="more-horizontal" size={20} />
              </PressableScale>
            ) : undefined
          }
        />

        <LookResultCard
          recommendation={liveRecommendation}
          detailHref={buildSelfieReviewHref(stableParams.requestId ?? '', liveRecommendation, requestInput?.anchorItemDescription)}
          {...(lookActions.showSave
            ? {
                onSave: () => void lookActions.handleSave(),
                isSaved: lookActions.isSaved,
                isSaving: lookActions.isSaving,
                saveLabel: SAVE_TO_FAVOURITES_LABEL,
                savedLabel: SAVED_TO_FAVOURITES_LABEL,
              }
            : {})}
          onSecondOpinion={() => setSecondOpinionVisible(true)}
          outfitFeedback={outfitFeedback}
          onOutfitFeedback={(thumb) => void handleOutfitFeedback(thumb)}
          closetItems={closetItems}
          matchMap={matchMap}
          matchFeedbackMap={matchFeedbackMap}
          regeneratingMatches={regeneratingMatches}
          onMatchThumbsUp={(suggestion, matchedItemId) => {
            trackClosetMatchThumbUp({ tier: tierSlug });
            handleMatchThumbsUp(tierSlug, suggestion, matchedItemId, liveRecommendation.title);
          }}
          onMatchThumbsDown={(suggestion, matchedItemId) => {
            trackClosetMatchThumbDown({ tier: tierSlug });
            handleMatchThumbsDown(tierSlug, suggestion, matchedItemId, liveRecommendation.title);
          }}
          anchorDescription={requestInput?.anchorItemDescription}
          anchorImageUrl={anchorImageUrl}
          anchorClosetItemId={anchorClosetItemId}
          metadataTags={matchedTier.bestFor.slice(0, 2)}
          // Package 06 (#18): reached after the illustration was already
          // seen full-bleed (Home hero / viewer / a Week or Looks thumbnail)
          // — a reduced-width preview shortens the path to "The pieces."
          illustrationPresentation="preview"
          onViewImage={
            viewerLooks.length
              ? () => viewer.open({ looks: viewerLooks, initialIndex: 0, openedFromLookIds: [tierSlug] })
              : undefined
          }
        />
      </View>

      {overflowOpen ? (
        <LooksGalleryItemMenu
          title={editorialTitle}
          actions={lookActions.overflow.map((action) => ({
            key: action.key,
            label: action.label,
            icon: 'trash' as const,
            destructive: action.destructive,
            onPress: () => lookActions.runOverflowAction(action.key),
          }))}
          onClose={() => setOverflowOpen(false)}
        />
      ) : null}

      <StylistChooserModal
        visible={secondOpinionVisible}
        subject={buildSecondOpinionSubject(liveRecommendation)}
        onClose={() => setSecondOpinionVisible(false)}
      />
    </AppScreen>
  );
}
