import { View } from 'react-native';

import { anchorClosetItemIdFrom } from '@/components/cards/look-result-card-helpers';
import { LookResultCard } from '@/components/cards/look-result-card';
import { StylistChooserModal } from '@/components/second-opinion/stylist-chooser-modal';
import { AppScreen } from '@/components/ui/app-screen';
import { ErrorState } from '@/components/ui/error-state';
import { ScreenHeader } from '@/components/ui/screen-header';
import { spacing } from '@/constants/theme';
import { trackClosetMatchThumbDown, trackClosetMatchThumbUp } from '@/lib/analytics';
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

  const tierSlug = stableParams.tier ?? '';
  const anchorUploadedImage = requestInput?.uploadedAnchorImage ?? null;
  const anchorImageUrl = anchorUploadedImage?.publicUrl ?? requestInput?.anchorImage?.uri ?? null;
  const anchorClosetItemId = anchorClosetItemIdFrom(anchorUploadedImage);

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
