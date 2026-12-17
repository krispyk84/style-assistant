import { useMemo } from 'react';
import { View } from 'react-native';

import { anchorClosetItemIdFrom } from '@/components/cards/look-result-card-helpers';
import { LookResultCard } from '@/components/cards/look-result-card';
import type { ImmersiveViewerLook } from '@/components/ui/immersive-outfit-viewer';
import { StylistChooserModal } from '@/components/second-opinion/stylist-chooser-modal';
import { WeekPickerModal } from '@/components/week/week-picker-modal';
import { AppScreen } from '@/components/ui/app-screen';
import { ErrorState } from '@/components/ui/error-state';
import { ScreenHeader } from '@/components/ui/screen-header';
import { spacing } from '@/constants/theme';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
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
// The same canonical Outfit Details presentation every other outfit surface
// uses (DESIGN.md's "The Anatomy of a Look"/"Canonical Outfit Details"), not
// a separate visual system. Reached from Week's calendar (an already-
// planned/not-yet-saved outfit: no Save, no Add to week, no Remove) —
// Second Opinion, preference feedback, and the selfie review all reuse
// LookResultCardView's own built-in handling of them.
//
// Project Swiss Package 07 (D04, #60): when opened from a Looks collection
// the route carries a detail context (lib/look-detail-actions.ts), and the
// screen adds that state's actions through existing seams — a History look
// gets "Save to favourites" via LookResultCardView's `onSave`; a favourite
// gets "Add to week" (onAddToWeek → the same WeekPickerModal/
// assignOutfitToWeekDay flow the Favourites gallery tile's own "Add to
// week" action uses) and a direct "Remove from favourites" button
// (onRemoveFromFavourites — reversible un-favouriting, not styled as
// destructive; Project Swiss ER05).
//
// Project Swiss ER03: Home passes its own `{ source: 'home' }` detail
// context — carrying no actions (resolveLookDetailActions treats it exactly
// like "no context") — purely so this screen knows the illustration was
// already seen full-bleed on Home's hero, and renders the reduced-width
// preview only in that one case. Every other origin (Week, Looks) renders
// the illustration at full width: Week's calendar-row thumbnail is a 56pt
// box, not a full-bleed reveal, so the "already seen it large" premise
// never held there.
//
// Project Swiss ER06: Week passes its own `{ source: 'week'; dayLabel }`
// detail context — also carrying no actions — purely so this screen can
// show the planned day's own label as the leading metadata tag, retaining
// that context on the detail rather than just the tier/"best for" tags
// every other origin shows.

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
          {...(lookActions.showSave
            ? {
                onSave: () => void lookActions.handleSave(),
                isSaved: lookActions.isSaved,
                isSaving: lookActions.isSaving,
                saveLabel: SAVE_TO_FAVOURITES_LABEL,
                savedLabel: SAVED_TO_FAVOURITES_LABEL,
              }
            : {})}
          onAddToWeek={lookActions.showAddToWeek ? () => lookActions.openWeekPicker() : undefined}
          onRemoveFromFavourites={lookActions.showRemoveFavourite ? () => lookActions.confirmRemoveFavourite() : undefined}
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
          // Project Swiss ER06: a planned day retains its date context here
          // — the first metadata tag when reached from Week, same row the
          // tier's own "best for" tags already use.
          metadataTags={
            detailContext?.source === 'week'
              ? [detailContext.dayLabel, ...matchedTier.bestFor.slice(0, 1)]
              : matchedTier.bestFor.slice(0, 2)
          }
          // Package 06 (#18) / Project Swiss ER03: only Home's own hero
          // genuinely shows this illustration full-bleed before handing off
          // to this screen, so only Home (its own 'home' detailContext,
          // carrying no actions — see lib/look-detail-actions.ts) gets the
          // reduced-width preview. Week's calendar row is a 56pt thumbnail,
          // not a full-bleed reveal — tapping the row reaches this screen
          // having seen only that thumbnail, so it renders full width, same
          // as Looks (History/Favourite) and Results.
          illustrationPresentation={detailContext?.source === 'home' ? 'preview' : 'full'}
          onViewImage={
            viewerLooks.length
              ? () => viewer.open({ looks: viewerLooks, initialIndex: 0, openedFromLookIds: [tierSlug] })
              : undefined
          }
        />
      </View>

      <WeekPickerModal
        visible={lookActions.weekPickerVisible}
        onClose={() => lookActions.closeWeekPicker()}
        onSelectDay={lookActions.handleAssignToWeek}
      />

      <StylistChooserModal
        visible={secondOpinionVisible}
        subject={buildSecondOpinionSubject(liveRecommendation)}
        onClose={() => setSecondOpinionVisible(false)}
      />
    </AppScreen>
  );
}
