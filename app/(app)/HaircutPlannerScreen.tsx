import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import ViewShot from 'react-native-view-shot';

import { HaircutGuideView } from '@/components/haircut/HaircutGuideView';
import { HairstyleTrendReportModal } from '@/components/haircut/HairstyleTrendReportModal';
import { HaircutSwipeDeck } from '@/components/haircut/HaircutSwipeDeck';
import { useHaircutGuideExport } from '@/components/haircut/useHaircutGuideExport';
import { ImagePickerField } from '@/components/forms/image-picker-field';
import { AppIcon } from '@/components/ui/app-icon';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { LoadingState } from '@/components/ui/loading-state';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { HaircutOption, SavedHaircutSession } from '@/types/api';
import { useHaircutPlanner } from './useHaircutPlanner';
import { useHairstyleTrendReport } from './useHairstyleTrendReport';

export function HaircutPlannerScreen() {
  const { theme } = useTheme();
  const {
    image, isPicking, isUploading, uploadError,
    pickFromLibrary, handleOpenCamera,
    stage, session, error,
    currentBatch, batchIndex, likedOptions,
    selectedOption, guide, angleShots, angleShotsError, isLoadingAngleShots,
    savedSessions, isLoadingSavedSessions, isSavingSession, isCurrentSessionSaved,
    deletingSessionId,
    startSession, handleSwipedRight, handleSwipedLeft, handleSwipedAll,
    reviewFavorites, requestMoreHaircuts, selectFinal, reset, goBack,
    saveHaircut, unsaveHaircut, openSavedSession, deleteSavedSession,
  } = useHaircutPlanner();

  const trendReport = useHairstyleTrendReport();

  const viewShotRef = useRef<ViewShot>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const { isSaving, message: exportMessage, saveToPhotos, shareGuide } = useHaircutGuideExport(viewShotRef, setIsCapturing);

  const readyCount = session?.options.filter((o) => o.status === 'ready' || o.status === 'failed').length ?? 0;
  const totalCount = session?.options.length ?? 0;

  // The ScrollView keeps whatever scroll offset it had before content resizes.
  // Stages vary hugely in content height (the upload form vs. a short spinner),
  // and within the upload stage itself, picking a photo grows the content by
  // several hundred px in one update (empty dashed box -> image preview). A
  // stale offset relative to the new (shorter or taller) content can leave the
  // viewport pointed past the end of it — reset to top whenever the stage OR
  // the picked image changes so the new content always starts visible.
  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [stage, image]);

  return (
    <AppScreen scrollable={stage !== 'swipe'} scrollRef={scrollRef} avoidsKeyboard={false}>
      <View style={{ gap: spacing.xl, paddingBottom: spacing.xl }}>
        {/* Tab bar navigates away, so a back button here is only shown where
            it steps back one stage within this flow (narrowed/guide) rather
            than just re-exiting the whole screen — see useHaircutPlanner's
            goBack() for which stages that applies to. */}
        {stage === 'upload' ? (
          <View style={{ gap: spacing.lg }}>
            <AppText variant="pageTitle">Haircut Planner</AppText>
            <ImagePickerField
              label="Your headshot"
              hint="A well-lit, front-facing photo works best."
              image={image}
              isPicking={isPicking || isUploading}
              error={uploadError}
              statusMessage={isUploading ? 'Uploading...' : null}
              pickLabel="Choose photo"
              contentPosition="top"
              onPick={() => void pickFromLibrary()}
              onTakePhoto={handleOpenCamera}
              onRemove={reset}
            />
            <PrimaryButton
              label="Find My Haircut"
              disabled={!image || isUploading}
              onPress={() => void startSession()}
            />

            <PressableScale
              scaleOnPress={false}
              accessibilityRole="button"
              accessibilityLabel="Hairstyle Trend Report"
              onPress={() => void trendReport.open()}
              style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs, justifyContent: 'center' }}>
              <AppIcon color={theme.colors.accent} name="sparkles" size={16} />
              <AppText variant="link" style={{ color: theme.colors.accent }}>
                Hairstyle Trend Report
              </AppText>
            </PressableScale>

            {isLoadingSavedSessions ? (
              <View style={{ alignItems: 'center', paddingVertical: spacing.md }}>
                <VestureOrbit size="small" accessibilityLabel="Loading saved haircuts" />
              </View>
            ) : savedSessions.length > 0 ? (
              <View style={{ gap: spacing.sm }}>
                <AppText variant="itemTitle">Saved haircuts</AppText>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
                  {savedSessions.map((saved) => (
                    <SavedHaircutCard
                      key={saved.sessionId}
                      saved={saved}
                      onPress={() => openSavedSession(saved)}
                      onDelete={() => void deleteSavedSession(saved.sessionId)}
                      isDeleting={deletingSessionId === saved.sessionId}
                    />
                  ))}
                </ScrollView>
              </View>
            ) : null}
          </View>
        ) : null}

        {stage === 'generating' ? (
          <LoadingState
            label="Rendering trendy haircuts on your photo."
            progress={{ current: readyCount, total: totalCount || 6 }}
          />
        ) : null}

        {stage === 'swipe' ? (
          <View style={{ gap: spacing.md }}>
            <HaircutSwipeDeck
              key={batchIndex}
              options={currentBatch}
              onSwipedRight={handleSwipedRight}
              onSwipedLeft={handleSwipedLeft}
              onSwipedAll={handleSwipedAll}
            />
            <AppText variant="secondaryBody" tone="muted" style={{ textAlign: 'center' }}>
              Swipe right to like, left to discard
            </AppText>
          </View>
        ) : null}

        {stage === 'swipe-choice' ? (
          <View style={{ alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.xl }}>
            <View style={{ gap: spacing.xs }}>
              <AppText variant="pageTitle" style={{ textAlign: 'center' }}>That's all of them</AppText>
              <AppText tone="muted" style={{ textAlign: 'center' }}>
                {likedOptions.length > 0
                  ? `You liked ${likedOptions.length} so far. Want to see more, or ready to review your favorites?`
                  : 'You haven\'t liked any yet. See more haircuts to keep looking.'}
              </AppText>
            </View>
            {error ? (
              <AppText variant="secondaryBody" style={{ color: theme.colors.danger, textAlign: 'center' }}>{error}</AppText>
            ) : null}
            <View style={{ alignSelf: 'stretch', gap: spacing.sm }}>
              <PrimaryButton label="See More Haircuts" onPress={() => void requestMoreHaircuts()} />
              <PrimaryButton
                label="Review My Favorites"
                onPress={reviewFavorites}
                variant="secondary"
                disabled={likedOptions.length === 0}
              />
            </View>
          </View>
        ) : null}

        {stage === 'more-loading' ? (
          <LoadingState
            label="Rendering more haircuts on your photo."
            progress={{ current: readyCount, total: totalCount }}
          />
        ) : null}

        {stage === 'narrowed' ? (
          <View style={{ gap: spacing.md }}>
            <BackChevron onPress={goBack} />
            <View style={{ gap: spacing.xs }}>
              <AppText variant="pageTitle">Your favorites</AppText>
              <AppText tone="muted">Pick one to build your barber guide.</AppText>
            </View>
            {/* Explicit paired rows, never a flexWrap container of percentage-
                width tiles — a wrapping row plus a main-axis gap silently
                overflows once the gap is added on top of two ~48%-wide tiles
                (DESIGN.md / AGENTS.md; the same regression the
                ClosetOutfitOverviewGrid fix addressed in Phase 02C). An odd
                final option gets an invisible flex: 1 spacer in its row's
                empty cell rather than stretching full-width. */}
            <View style={{ gap: spacing.md }}>
              {pairRows(likedOptions).map(([first, second]) => (
                <View key={first.id} style={{ flexDirection: 'row', gap: spacing.md }}>
                  <HaircutOptionCard option={first} onPress={() => void selectFinal(first)} />
                  {second ? (
                    <HaircutOptionCard option={second} onPress={() => void selectFinal(second)} />
                  ) : (
                    <View style={{ flex: 1 }} />
                  )}
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {stage === 'guide-loading' ? (
          <LoadingState label="Writing your barber guide." />
        ) : null}

        {stage === 'guide' && selectedOption && guide ? (
          <View style={{ gap: spacing.lg }}>
            {/* Outside ViewShot — it captures everything inside it for the
                Save to Photos / Share export, so an app-only back control
                has no place baked into that exported image. */}
            <BackChevron onPress={goBack} />
            <ViewShot ref={viewShotRef} options={{ format: 'png', quality: 1 }}>
              <HaircutGuideView
                option={selectedOption}
                guide={guide}
                angleShots={angleShots}
                isLoadingAngleShots={isLoadingAngleShots}
                angleShotsError={angleShotsError}
                isSaved={isCurrentSessionSaved}
                isSaving={isSavingSession}
                onSave={() => void saveHaircut()}
                onUnsave={() => void unsaveHaircut()}
                hideSaveButton={isCapturing}
              />
            </ViewShot>
            {exportMessage ? (
              <AppText variant="metadata" tone="muted" style={{ textAlign: 'center' }}>{exportMessage}</AppText>
            ) : null}
            <PrimaryButton label="Save to Photos" onPress={() => void saveToPhotos()} disabled={isSaving} />
            <PrimaryButton label="Share / Save to Files" onPress={() => void shareGuide()} variant="secondary" disabled={isSaving} />
            <PrimaryButton label="Start Over" onPress={reset} variant="secondary" />
          </View>
        ) : null}

        {stage === 'error' ? (
          <View style={{ alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xl }}>
            <AppText style={{ color: theme.colors.danger, textAlign: 'center' }}>{error}</AppText>
            <PrimaryButton label="Start Over" onPress={reset} />
          </View>
        ) : null}
      </View>

      <HairstyleTrendReportModal
        visible={trendReport.isOpen}
        isLoading={trendReport.isLoading}
        isGenerating={trendReport.isGenerating}
        styles={trendReport.styles}
        isStale={trendReport.isStale}
        error={trendReport.error}
        onClose={trendReport.close}
      />
    </AppScreen>
  );
}

/** Bare back chevron, no label — used only where goBack() steps back one
 * stage within this flow (narrowed/guide), not to leave the screen (the tab
 * bar already does that everywhere else in the flow). */
function BackChevron({ onPress }: { onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <PressableScale
      scaleOnPress={false}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={onPress}
      style={{ alignSelf: 'flex-start' }}>
      <AppIcon color={theme.colors.text} name="chevron-left" size={24} />
    </PressableScale>
  );
}

/** Chunks a list into explicit pairs for the two-column paired-row layout. */
function pairRows<T>(items: T[]): [T, T | undefined][] {
  const pairs: [T, T | undefined][] = [];
  for (let i = 0; i < items.length; i += 2) pairs.push([items[i], items[i + 1]]);
  return pairs;
}

function SavedHaircutCard({
  saved, onPress, onDelete, isDeleting,
}: {
  saved: SavedHaircutSession;
  onPress: () => void;
  onDelete: () => void;
  isDeleting: boolean;
}) {
  const { theme } = useTheme();
  return (
    <PressableScale
      scaleOnPress={false}
      accessibilityRole="button"
      accessibilityLabel={saved.styleLabel}
      onPress={onPress}
      style={{
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        gap: spacing.xs,
        overflow: 'hidden',
        width: 120,
      }}>
      <View style={{ alignItems: 'center', backgroundColor: theme.colors.card, height: 120, justifyContent: 'center', width: '100%' }}>
        {saved.option.imageUrl ? (
          <Image contentFit="contain" source={{ uri: saved.option.imageUrl }} style={{ height: '100%', width: '100%' }} />
        ) : (
          <AppIcon color={theme.colors.subtleText} name="person" size={24} />
        )}
        <PressableScale
          scaleOnPress={false}
          accessibilityRole="button"
          accessibilityLabel="Delete saved haircut"
          accessibilityState={{ disabled: isDeleting }}
          disabled={isDeleting}
          hitSlop={8}
          onPress={(event) => {
            event.stopPropagation();
            onDelete();
          }}
          containerStyle={{ opacity: isDeleting ? 0.5 : 1 }}
          style={{
            alignItems: 'center',
            backgroundColor: theme.colors.surface,
            borderRadius: radius.pill,
            height: 24,
            justifyContent: 'center',
            position: 'absolute',
            right: 4,
            top: 4,
            width: 24,
          }}>
          {isDeleting ? (
            <VestureOrbit size="small" accessibilityLabel="Deleting saved haircut" />
          ) : (
            <AppIcon color={theme.colors.danger} name="trash" size={13} />
          )}
        </PressableScale>
      </View>
      <AppText variant="caption" numberOfLines={1} style={{ paddingHorizontal: spacing.xs, paddingBottom: spacing.xs }}>
        {saved.styleLabel}
      </AppText>
    </PressableScale>
  );
}

function HaircutOptionCard({ option, onPress }: { option: HaircutOption; onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <PressableScale
      scaleOnPress={false}
      accessibilityRole="button"
      accessibilityLabel={option.styleLabel}
      onPress={onPress}
      style={{
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        flex: 1,
        gap: spacing.xs,
        overflow: 'hidden',
      }}>
      <View style={{ alignItems: 'center', backgroundColor: theme.colors.card, height: 160, justifyContent: 'center', width: '100%' }}>
        {option.imageUrl ? (
          <Image contentFit="contain" source={{ uri: option.imageUrl }} style={{ height: '100%', width: '100%' }} />
        ) : (
          <AppIcon color={theme.colors.subtleText} name="person" size={28} />
        )}
      </View>
      <View style={{ padding: spacing.sm }}>
        <AppText variant="caption">{option.styleLabel}</AppText>
      </View>
    </PressableScale>
  );
}
