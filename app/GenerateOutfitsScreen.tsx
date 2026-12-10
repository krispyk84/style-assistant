import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { ClosetOutfitLookbookPage } from '@/components/closet/ClosetOutfitLookbookPage';
import { ClosetOutfitOverviewGrid } from '@/components/closet/ClosetOutfitOverviewGrid';
import { StylistChooserModal } from '@/components/second-opinion/stylist-chooser-modal';
import { AppIcon } from '@/components/ui/app-icon';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { ErrorState } from '@/components/ui/error-state';
import { GenerationLoader } from '@/components/ui/generation-loader';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { WeekPickerModal } from '@/components/week/week-picker-modal';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { buildSecondOpinionSubjectFromClosetOutfit } from '@/lib/outfit-utils';
import { buildGenerationStatusLine } from '@/lib/generation-status-line';
import { record } from '@/lib/generation-timing';
import { useGenerateOutfitsResults } from './useGenerateOutfitsResults';

// ── Build from closet — editorial lookbook ───────────────────────────────────
//
// The Wardrobe Edit, Part IV: one complete outfit at a time, horizontally
// swipeable, the illustration dominant — replacing the old vertical stack
// of five fully-expanded cards. Each page renders through the canonical
// LookResultCardView (see ClosetOutfitLookbookPage) — there is no separate
// detail screen for this flow, matching every other caller of that view.

export function GenerateOutfitsScreen() {
  const { theme } = useTheme();
  const {
    formality, requestedCount, runId, resultMetadataTags, wardrobeName, stage, outfits, variations, error,
    savedOutfitIds, savingOutfitId, updatingAccessoryOutfitId, weekPickerOutfit, setWeekPickerOutfit,
    secondOpinionOutfit, setSecondOpinionOutfit, readyCount, isGeneratingMore, cancelRemainingGeneration,
    handleCancelGeneration, loadOutfits, selectOutfit, backToOutfits, handleSaveOutfit, handleAssignToWeek, handleFeedback, handleToggleAccessory, handleRetrySketch,
  } = useGenerateOutfitsResults();

  const isVariations = stage === 'variations' || stage === 'variations-loading';
  const list = isVariations ? variations : outfits;

  const [pageIndex, setPageIndex] = useState(0);
  const [isOverviewOpen, setIsOverviewOpen] = useState(false);
  const [pagerWidth, setPagerWidth] = useState(0);
  const pagerRef = useRef<ScrollView>(null);

  // Reset to the first page whenever the list identity changes (base
  // outfits <-> variations) — never when a pending outfit's own image
  // simply arrives (list identity is the same array reference's contents
  // updating in place via setState, not a swap), so an in-progress swipe
  // or the user's chosen page is never disturbed by a background arrival.
  useEffect(() => {
    setPageIndex(0);
    pagerRef.current?.scrollTo({ x: 0, animated: false });
  }, [isVariations]);

  // First recommendation displayed, first paint — the "state set"
  // timestamp is recorded by the hook when it sets the outfits; this
  // effect records the paint side, after the commit that first renders
  // the lookbook, once per screen instance. "State set" ≠ "pixels on
  // screen": report both.
  const firstPaintRecordedRef = useRef(false);
  useEffect(() => {
    if (firstPaintRecordedRef.current) return;
    if (stage !== 'outfits' && stage !== 'variations') return;
    firstPaintRecordedRef.current = true;
    record('recommendation-ready', { requestId: runId, detail: { point: 'ui-first-paint' } });
  }, [stage, runId]);

  function jumpToPage(index: number) {
    setPageIndex(index);
    pagerRef.current?.scrollTo({ x: index * pagerWidth, animated: false });
  }

  if (stage === 'loading' || stage === 'variations-loading') {
    return (
      <AppScreen avoidsKeyboard={false}>
        <View style={{ alignItems: 'center', flex: 1, gap: spacing.md, justifyContent: 'center' }}>
          <GenerationLoader
            status={buildGenerationStatusLine({
              totalLooks: requestedCount,
              variationsLoading: stage === 'variations-loading',
            })}
            wardrobeName={wardrobeName}
          />
          <PressableScale accessibilityLabel="Cancel" accessibilityRole="button" hitSlop={8} onPress={() => { handleCancelGeneration(); router.back(); }} scaleOnPress={false} style={{ marginTop: spacing.sm }}>
            <AppText tone="muted" variant="link">Cancel</AppText>
          </PressableScale>
        </View>
      </AppScreen>
    );
  }

  if (stage === 'error') {
    // WP5: the canonical ErrorState, not the bespoke danger-coloured text
    // this screen used to render (no title, no failedDetail, raw service
    // message). The failure is already classified in the hook — the title
    // names the failure kind (no key / unreachable / timeout / …), and a
    // missing key offers Settings as the secondary action.
    return (
      <AppScreen backButton avoidsKeyboard={false}>
        <ErrorState
          title={error?.title ?? 'Something went wrong'}
          message={error?.message ?? 'Please try again.'}
          onRetry={error?.kind === 'insufficient-wardrobe' ? () => void loadOutfits(null) : () => void loadOutfits()}
          retryLabel={error?.kind === 'insufficient-wardrobe' ? 'Try with your entire closet' : undefined}
          actionLabel={error?.needsApiKey ? 'Open Settings' : undefined}
          actionHref={error?.needsApiKey ? '/settings' : undefined}
        />
      </AppScreen>
    );
  }

  return (
    <AppScreen avoidsKeyboard={false}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <PressableScale accessibilityLabel="Back" accessibilityRole="button" hitSlop={10} onPress={() => (isVariations ? backToOutfits() : router.back())}>
          <AppIcon color={theme.colors.text} name="chevron-left" size={24} />
        </PressableScale>
        <AppText tone="muted" variant="metadata">
          {String(pageIndex + 1).padStart(2, '0')} / {String(list.length).padStart(2, '0')}
        </AppText>
        <PressableScale hitSlop={11} accessibilityLabel="View the collection" accessibilityRole="button" onPress={() => setIsOverviewOpen(true)}>
          <AppIcon color={theme.colors.text} name="layers" size={22} />
        </PressableScale>
      </View>

      {isGeneratingMore ? (
        <PressableScale
          accessibilityLabel="Stop generating remaining looks"
          accessibilityRole="button"
          onPress={cancelRemainingGeneration}
          scaleOnPress={false}
          style={{ alignItems: 'center', alignSelf: 'center', flexDirection: 'row', gap: spacing.xs, marginTop: spacing.sm }}>
          <VestureOrbit size="small" />
          <AppText tone="muted" variant="metadata">
            {readyCount} of {list.length} ready · Stop
          </AppText>
        </PressableScale>
      ) : null}

      <View
        style={{ flex: 1, marginHorizontal: -spacing.lg, marginTop: spacing.sm }}
        onLayout={(e) => setPagerWidth(e.nativeEvent.layout.width)}>
        {pagerWidth > 0 ? (
          <ScrollView
            ref={pagerRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) => setPageIndex(Math.round(e.nativeEvent.contentOffset.x / pagerWidth))}>
            {list.map((outfit) => {
              const savedId = outfit.id;
              return (
                <ScrollView
                  key={outfit.id}
                  style={{ width: pagerWidth }}
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={{ gap: spacing.lg, padding: spacing.lg }}>
                  <ClosetOutfitLookbookPage
                    outfit={outfit}
                    formality={formality}
                    metadataTags={resultMetadataTags}
                    isSaved={savedOutfitIds.includes(savedId)}
                    isSaving={savingOutfitId === savedId}
                    onSave={() => void handleSaveOutfit(outfit)}
                    onAddToWeek={() => setWeekPickerOutfit(outfit)}
                    onFeedback={(value) => void handleFeedback(outfit, value)}
                    onSecondOpinion={() => setSecondOpinionOutfit(outfit)}
                    isUpdatingAccessories={updatingAccessoryOutfitId === outfit.id}
                    onToggleHat={() => void handleToggleAccessory(outfit, { includeHat: !outfit.items.some((item) => item.category === 'Hat') })}
                    onToggleBag={() => void handleToggleAccessory(outfit, { includeBag: !outfit.items.some((item) => item.category === 'Bag') })}
                    onGenerateVariants={(swapItemIds) => void selectOutfit(outfit, swapItemIds)}
                  />
                </ScrollView>
              );
            })}
          </ScrollView>
        ) : null}
      </View>

      {isVariations ? (
        <PrimaryButton label="Back to the outfits" onPress={backToOutfits} variant="secondary" style={{ marginTop: spacing.sm }} />
      ) : null}

      <WeekPickerModal
        visible={weekPickerOutfit !== null}
        onClose={() => setWeekPickerOutfit(null)}
        onSelectDay={(dayKey, dayLabel) => void handleAssignToWeek(dayKey, dayLabel)}
      />

      {secondOpinionOutfit ? (
        <StylistChooserModal
          visible
          subject={buildSecondOpinionSubjectFromClosetOutfit(secondOpinionOutfit)}
          onClose={() => setSecondOpinionOutfit(null)}
        />
      ) : null}

      {isOverviewOpen ? (
        <ClosetOutfitOverviewGrid
          outfits={list}
          onSelect={jumpToPage}
          onRetry={handleRetrySketch}
          onClose={() => setIsOverviewOpen(false)}
        />
      ) : null}
    </AppScreen>
  );
}
