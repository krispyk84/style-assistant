import { useMemo } from 'react';
import { View } from 'react-native';

import { anchorClosetItemIdFrom } from '@/components/cards/look-result-card-helpers';
import { LookResultCard } from '@/components/cards/look-result-card';
import type { ImmersiveViewerLook } from '@/components/ui/immersive-outfit-viewer';
import { StylistChooserModal } from '@/components/second-opinion/stylist-chooser-modal';
import { AppScreen } from '@/components/ui/app-screen';
import { ErrorState } from '@/components/ui/error-state';
import { ScreenHeader } from '@/components/ui/screen-header';
import { spacing } from '@/constants/theme';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import { trackClosetMatchThumbDown, trackClosetMatchThumbUp } from '@/lib/analytics';
import { buildViewerDetailFromRecommendation } from '@/lib/immersive-viewer-helpers';
import { buildSecondOpinionSubject } from '@/lib/outfit-utils';
import { buildSelfieReviewHref } from '@/lib/look-route';
import { useTierDetailActions } from './useTierDetailActions';
import { useTierDetailData } from './useTierDetailData';
import { useTierDetailMatching } from './useTierDetailMatching';

// ── Screen ─────────────────────────────────────────────────────────────────────
//
// Reached from Week's calendar (an already-planned outfit) — the same
// canonical Outfit Details presentation every other outfit surface uses
// (DESIGN.md's "The Anatomy of a Look"/"Canonical Outfit Details"), not a
// separate visual system. No Save/Add-to-week actions here (the outfit is
// already planned); Second Opinion, preference feedback, and the selfie
// review all reuse LookResultCardView's own built-in handling of them.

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
  const tierSlug = stableParams.tier ?? '';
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
        <ScreenHeader showBack />

        <LookResultCard
          recommendation={liveRecommendation}
          detailHref={buildSelfieReviewHref(stableParams.requestId ?? '', liveRecommendation, requestInput?.anchorItemDescription)}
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

      <StylistChooserModal
        visible={secondOpinionVisible}
        subject={buildSecondOpinionSubject(liveRecommendation)}
        onClose={() => setSecondOpinionVisible(false)}
      />
    </AppScreen>
  );
}
