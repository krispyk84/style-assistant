import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';

import { TripDayCard } from '@/components/cards/trip-day-card';
import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { FloatingBackButton } from '@/components/ui/floating-back-button';
import { GenerationLoader } from '@/components/ui/generation-loader';
import { LoadingState } from '@/components/ui/loading-state';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useWardrobes } from '@/hooks/use-wardrobes';
import { buildPackingListHref } from '@/lib/trip-route';
import { useTripResultsActions, type PersistDayFn } from './useTripResultsActions';
import { useTripResultsData } from './useTripResultsData';
import { useTripSketchPolling } from './useTripSketchPolling';

// ── Screen ────────────────────────────────────────────────────────────────────

export function TripResultsScreen() {
  const { tripId, destination, savedTripId, isProgressiveGeneration } = useLocalSearchParams<{
    tripId: string;
    destination: string;
    savedTripId?: string;
    isProgressiveGeneration?: string;
  }>();
  const { theme } = useTheme();
  const [showFloatingBack, setShowFloatingBack] = useState(false);

  const isProgressive = isProgressiveGeneration === '1';

  const {
    plan,
    days,
    setDays,
    isLoading,
    errorMessage,
    progressDay,
    totalProgressDays,
    closetItems,
    draftCollectionId,
    isInsufficientWardrobeError,
    retryWithEntireCloset,
    stopGeneration,
  } = useTripResultsData({ tripId, savedTripId, isProgressive });
  const { getName } = useWardrobes();
  const loaderCollectionId = plan?.collectionId ?? draftCollectionId;
  const loaderWardrobeName = loaderCollectionId ? getName(loaderCollectionId) : null;
  // Bridges useTripResultsActions' persistDay into useTripSketchPolling
  // without either hook importing the other (useTripSketchPolling is
  // instantiated first, since useTripResultsActions needs its
  // startSketchPoll/stopSketchPoll — persistDay isn't available yet at that
  // point). The effect below keeps this pointed at the CURRENT persistDay on
  // every render, so a poll tick — which may fire minutes after
  // startSketchPoll was called — never invokes a stale closure. The initial
  // value throws rather than silently no-opping if somehow called before the
  // first effect run, which cannot happen in practice (sketch polling only
  // starts after a user-initiated "Generate Sketch" tap, well after mount).
  const persistDayRef = useRef<PersistDayFn>(async () => {
    throw new Error('persistDayRef invoked before useTripResultsActions initialized persistDay');
  });

  const { startSketchPoll, stopSketchPoll } = useTripSketchPolling({ setDays, persistDayRef });
  const {
    regeneratingDays,
    isSaving,
    savedDbId,
    updatingAccessoryDayId,
    persistDay,
    handleGenerateSketch,
    handleLove,
    handleHate,
    resolveAnchorConflictByOverride,
    handleGenerateVariants,
    handleSwapOutfit,
    handleSaveTrip,
    handleToggleDayAccessory,
    handleRemoveItemFromDay,
  } = useTripResultsActions({
    plan,
    days,
    setDays,
    tripId,
    savedTripId,
    startSketchPoll,
    stopSketchPoll,
  });

  useEffect(() => {
    persistDayRef.current = persistDay;
  }, [persistDay]);

  // ── Packing list navigation ──────────────────────────────────────────────────

  function handleOpenPackingList() {
    const activeTripId = plan?.tripId ?? tripId;
    if (!activeTripId) return;
    router.push(buildPackingListHref({ tripId: activeTripId, savedTripId }));
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  const showContent = !isLoading && !errorMessage;
  const isSaved = savedDbId !== null;
  const isStillGenerating = isProgressive && totalProgressDays > 0 && !isLoading;

  if (isLoading) {
    // Canonical generation presentation (GEN_CONSOLIDATION): the initial
    // trip-plan wait renders the shared GenerationLoader, not the generic
    // LoadingState — the same Orbit, typography, positioning, and wit as
    // every other full-screen generation gate. The status is a single line:
    // the real day progress while the progressive loop runs ("Styling day
    // N of M."), the plain travel-wardrobe line while a saved plan loads.
    // Cancel stops the progressive loop (days already generated are kept
    // and the trip stays resumable) and returns to the planner.
    // Trip days are not outfit "looks", so the day line is built here
    // rather than through buildGenerationStatusLine (which is for looks).
    const tripStatusLine =
      isProgressive && totalProgressDays > 0
        ? `Styling day ${progressDay + 1} of ${totalProgressDays}.`
        : 'Building your travel wardrobe.';
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top', 'bottom']}>
        <View style={{ flex: 1, justifyContent: 'center', padding: spacing.lg }}>
          <GenerationLoader status={tripStatusLine} wardrobeName={loaderWardrobeName} />
          <View style={{ alignItems: 'center', marginTop: spacing.md }}>
            <PrimaryButton
              variant="secondary"
              size="compact"
              label="Cancel generation"
              onPress={() => {
                stopGeneration();
                router.back();
              }}
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.lg + 72, gap: spacing.xl }}
        onScroll={(e) => setShowFloatingBack(e.nativeEvent.contentOffset.y > 80)}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}>

        {/* Header */}
        <View style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <PressableScale accessibilityLabel="Back" accessibilityRole="button" hitSlop={11} onPress={() => router.back()} style={{ padding: spacing.xs }}>
              <AppIcon name="arrow-left" color={theme.colors.text} size={20} />
            </PressableScale>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="pageTitle">Trip Outfit Plan</AppText>
              <AppText tone="muted">{destination ?? plan?.destination ?? 'Your trip'}</AppText>
            </View>
          </View>

          {/* Save trip button — below title */}
          {showContent && (
            <PressableScale
              accessibilityLabel={isSaved ? 'Saved' : 'Save Trip'}
              accessibilityRole="button"
              onPress={isSaved ? undefined : () => void handleSaveTrip()}
              disabled={isSaving}
              style={{
                alignSelf: 'flex-start',
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.xs,
                backgroundColor: isSaved ? theme.colors.subtleSurface : theme.colors.text,
                borderRadius: radius.pill,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm - 1,
              }}>
              {isSaving ? (
                <VestureOrbit size="small" color={theme.colors.inverseText} accessibilityLabel="Saving trip" />
              ) : (
                <AppIcon
                  name={isSaved ? 'bookmark-filled' : 'bookmark'}
                  color={isSaved ? theme.colors.accent : theme.colors.inverseText}
                  size={13}
                />
              )}
              <AppText
                variant="metadata"
                style={{
                  color: isSaved ? theme.colors.mutedText : theme.colors.inverseText,
                  fontFamily: theme.fonts.sansMedium,
                }}>
                {isSaving ? 'Saving' : isSaved ? 'Saved' : 'Save Trip'}
              </AppText>
            </PressableScale>
          )}
        </View>

        {errorMessage ? (
          <View style={{ alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xl }}>
            <AppText tone="muted" style={{ textAlign: 'center' }}>
              {errorMessage}
            </AppText>
            {isInsufficientWardrobeError ? (
              <PrimaryButton
                variant="secondary"
                size="compact"
                label="Try with your entire closet"
                onPress={retryWithEntireCloset}
              />
            ) : null}
          </View>
        ) : (
          <>
            {days.map((day) => (
              <TripDayCard
                key={day.id}
                day={day}
                closetItems={closetItems}
                isRegenerating={regeneratingDays.has(day.id)}
                onGenerateSketch={() => void handleGenerateSketch(day)}
                onLove={() => void handleLove(day)}
                onHate={() => void handleHate(day)}
                onResolveAnchorConflict={(targetDay) => void resolveAnchorConflictByOverride(targetDay)}
                onGenerateVariants={handleGenerateVariants}
                onToggleAccessory={(targetDay, toggle) => void handleToggleDayAccessory(targetDay, toggle)}
                isUpdatingAccessories={updatingAccessoryDayId === day.id}
                onRemoveFromOutfit={(targetDay, itemId, accessoryState) => void handleRemoveItemFromDay(targetDay, itemId, accessoryState)}
                onSwapOutfit={handleSwapOutfit}
              />
            ))}

            {/* Progressive generation "still building" footer */}
            {isStillGenerating && (
              <LoadingState
                label="Styling the next day…"
                progress={{ current: progressDay, total: totalProgressDays }}
              />
            )}
          </>
        )}
      </ScrollView>

      {/* Fixed bottom — Packing List button */}
      {showContent && (
        <View
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            paddingHorizontal: spacing.lg,
            paddingBottom: spacing.lg,
            paddingTop: spacing.sm,
            backgroundColor: theme.colors.background,
            borderTopWidth: 1,
            borderTopColor: theme.colors.border,
          }}>
          <PrimaryButton
            label="Packing list"
            icon="suitcase"
            onPress={handleOpenPackingList}
          />
        </View>
      )}

      {showFloatingBack && <FloatingBackButton />}
    </SafeAreaView>
  );
}

export { TripResultsScreen as default };
