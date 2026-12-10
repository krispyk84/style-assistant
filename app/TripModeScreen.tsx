import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { ClosetReadinessTracker, joinWithAnd } from '@/components/closet/ClosetReadinessTracker';
import { WardrobeManagerSheet } from '@/components/closet/WardrobeManagerSheet';
import { WardrobePickerSheet } from '@/components/closet/WardrobePickerSheet';
import { WardrobeSelector } from '@/components/closet/WardrobeSelector';
import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { FloatingBackButton } from '@/components/ui/floating-back-button';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { loadAppSettings, saveAppSettings } from '@/lib/app-settings-storage';
import { recordError } from '@/lib/crashlytics';
import { evaluateClosetReadiness, type ClosetReadiness } from '@/lib/closet-readiness';
import { tripDraftStorage } from '@/lib/trip-draft-storage';
import type { TripDraft } from '@/lib/trip-draft-storage';
import { buildTripAnchorsHref, buildTripResultsHref, createTripId, parseTripAnchorMode } from '@/lib/trip-route';
import { closetService } from '@/services/closet';
import { saveTripPlanAnchors, saveTripPlanDraft } from '@/services/trip-plans';
import type { TripAnchorInput } from '@/services/trip-outfits';
import { useWardrobes } from '@/hooks/use-wardrobes';
import type { AnchorMode } from './trip-anchors-types';

const MODE_CONFIG: { id: AnchorMode; icon: AppIconName; title: string; copy: string }[] = [
  {
    id:    'guided',
    icon:  'sparkles',
    title: 'Guided',
    copy:  "Give me some direction and I'll build around it.",
  },
  {
    id:    'manual',
    icon:  'star',
    title: 'Anchors',
    copy:  'Choose key pieces you want to wear and I\'ll build outfits around them.',
  },
  {
    id:    'fullCloset',
    icon:  'closet',
    title: 'From My Closet',
    copy:  'Build the complete trip wardrobe for me using what I already own.',
  },
];

export function TripModeScreen() {
  const { theme } = useTheme();
  const [mode, setMode] = useState<AnchorMode>('guided');
  const [draft, setDraft] = useState<TripDraft | null>(null);
  const [readiness, setReadiness] = useState<ClosetReadiness | null>(null);
  const [isBuilding, setIsBuilding] = useState(false);
  const [showFloatingBack, setShowFloatingBack] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);

  // Wardrobe scope (wardrobe-aware generation pass) — applies to every
  // anchor mode, not just "From My Closet": it scopes the AI-selected
  // closet pool there, and the Guided/Anchors candidate pool everywhere
  // else (see useTripAnchorData.ts). A resumed draft's own choice wins;
  // otherwise it hydrates from the remembered lastTripCollectionId.
  const { wardrobes, isLoading: wardrobesLoading } = useWardrobes();
  const [collectionId, setCollectionId] = useState<string | null>(null);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [managerVisible, setManagerVisible] = useState(false);

  useEffect(() => {
    tripDraftStorage.load().then((d) => {
      if (d) {
        setDraft(d);
        if (d.collectionId !== undefined) {
          setCollectionId(d.collectionId ?? null);
        } else {
          void loadAppSettings().then((settings) => setCollectionId(settings.lastTripCollectionId ?? null));
        }
        // Restore previously selected mode so going back from trip-anchors preserves choice
        if (d.pendingAnchorMode) {
          const restored = d.pendingAnchorMode === 'fullCloset' ? 'fullCloset' : parseTripAnchorMode(d.pendingAnchorMode);
          setMode(restored);
        }
      } else {
        void loadAppSettings().then((settings) => setCollectionId(settings.lastTripCollectionId ?? null));
      }
    }).catch(() => {});

    void closetService.getItems().then((res) => {
      if (res.success && res.data) {
        setReadiness(evaluateClosetReadiness(res.data.items));
      }
    }).catch((error) => recordError(error, 'trip_mode_closet_readiness'));
  }, []);

  // Never leave "From My Closet" selected if the closet turns out not to be
  // ready (readiness loads asynchronously, after the mode-restore above).
  useEffect(() => {
    if (readiness && !readiness.ready && mode === 'fullCloset') setMode('guided');
  }, [readiness, mode]);

  async function handleBuild() {
    if (!draft || isBuilding) return;

    if (mode !== 'fullCloset') {
      setIsBuilding(true);
      await tripDraftStorage.save({ ...draft, pendingAnchorMode: mode, collectionId }).catch(() => {});
      void saveAppSettings({ lastTripCollectionId: collectionId });
      router.push(buildTripAnchorsHref(mode));
      setIsBuilding(false);
      return;
    }

    // "From My Closet" has no anchor-selection step — go straight to
    // progressive per-day generation, same as Guided/Anchors do once THEY
    // finish anchor selection (see useTripAnchorSubmit.ts).
    setIsBuilding(true);
    setBuildError(null);
    try {
      const planId = await saveTripPlanDraft({
        destination: draft.destinationLabel,
        country: draft.country,
        departureDate: draft.departureDate,
        returnDate: draft.returnDate,
        numDays: draft.numDays,
        travelParty: draft.travelParty,
        purposes: draft.purposes,
        climateLabel: draft.climateLabel,
        styleVibe: draft.styleVibe,
        willSwim: draft.willSwim,
        fancyNights: draft.fancyNights,
        workoutClothes: draft.workoutClothes,
        laundryAccess: draft.laundryAccess,
        shoesCount: draft.shoesCount,
        jacketsCount: draft.jacketsCount,
        carryOnOnly: draft.carryOnOnly,
        rewearOk: draft.rewearOk,
        activities: draft.activities,
        dressCode: draft.dressCode,
        specialNeeds: draft.specialNeeds,
        anchorMode: 'fullCloset',
      });

      const anchorInputs: TripAnchorInput[] = draft.pendingAnchors ?? [];
      if (planId) void saveTripPlanAnchors(planId, 'fullCloset', anchorInputs);

      await tripDraftStorage.save({ ...draft, pendingAnchorMode: 'fullCloset', collectionId });
      void saveAppSettings({ lastTripCollectionId: collectionId });

      const tripId = createTripId();
      router.push(buildTripResultsHref({
        tripId,
        destination: draft.destinationLabel,
        isProgressiveGeneration: true,
      }));
    } catch (err) {
      setBuildError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsBuilding(false);
    }
  }

  const visibleModes = readiness?.ready ? MODE_CONFIG : MODE_CONFIG.filter((m) => m.id !== 'fullCloset');

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 120, gap: spacing.xl }}
        onScroll={(e) => setShowFloatingBack(e.nativeEvent.contentOffset.y > 80)}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}>

        {/* Header */}
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
          <PressableScale accessibilityLabel="Back" accessibilityRole="button" hitSlop={11} onPress={() => router.back()} style={{ padding: spacing.xs, marginTop: 2 }}>
            <AppIcon name="arrow-left" color={theme.colors.text} size={20} />
          </PressableScale>
          <View style={{ flex: 1, gap: 4 }}>
            <AppText variant="pageTitle">How should I build your outfits?</AppText>
            {draft && (
              <AppText variant="caption" style={{ color: theme.colors.accent, marginTop: 4 }}>
                {draft.destinationLabel} · {draft.numDays} day{draft.numDays !== 1 ? 's' : ''}
              </AppText>
            )}
          </View>
        </View>

        {/* Mode options — big selectable cards, not radio rows */}
        <View style={{ gap: spacing.sm }}>
          {visibleModes.map((m) => {
            const isActive = mode === m.id;
            return (
              <PressableScale
                key={m.id}
                accessibilityLabel={m.title}
                accessibilityRole="button"
                accessibilityState={{ selected: isActive }}
                onPress={() => setMode(m.id)}
                style={{
                  backgroundColor: theme.colors.surface,
                  borderColor:     isActive ? theme.colors.text : theme.colors.border,
                  borderRadius: radius.lg,
                  borderWidth: isActive ? 2 : 1,
                  padding: spacing.lg,
                  gap: spacing.sm,
                  flexDirection: 'row',
                  alignItems: 'center',
                }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: isActive ? theme.colors.text : theme.colors.subtleSurface,
                    borderRadius: radius.pill,
                    height: 44,
                    justifyContent: 'center',
                    width: 44,
                  }}>
                  <AppIcon color={isActive ? theme.colors.inverseText : theme.colors.subtleText} name={m.icon} size={20} />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <AppText variant="body" style={{ fontFamily: theme.fonts.sansMedium }}>{m.title}</AppText>
                  <AppText tone="muted" variant="secondaryBody">{m.copy}</AppText>
                </View>
                {isActive ? <AppIcon color={theme.colors.text} name="check-circle" size={20} /> : null}
              </PressableScale>
            );
          })}
        </View>

        {/* Wardrobe scope (wardrobe-aware generation pass) — applies to
            every mode now, not just "From My Closet": it scopes the AI
            candidate pool for Guided/Anchors too (useTripAnchorData.ts),
            not only the fully-automatic closet trip. Sits under the mode
            cards so the choice reads as part of the brief, not a
            separate step. */}
        <WardrobeSelector
          label="Use pieces from"
          value={collectionId ?? null}
          wardrobes={wardrobes}
          isLoading={wardrobesLoading}
          onPress={() => setPickerVisible(true)}
        />

        {/* Insufficient-closet fallback — reuses the SAME readiness result and
            progress tracker Home's "Generate Outfits From My Closet" uses;
            no separate threshold. Guided/Anchors remain fully available. */}
        {readiness && !readiness.ready ? (
          <View
            style={{
              backgroundColor: theme.colors.subtleSurface,
              borderColor: theme.colors.border,
              borderRadius: radius.lg,
              borderWidth: 1,
              gap: spacing.md,
              padding: spacing.lg,
            }}>
            <View style={{ gap: spacing.xs }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm }}>
                <AppIcon color={theme.colors.subtleText} name="closet" size={18} />
                <AppText tone="subtle" variant="secondaryBody" style={{ fontFamily: theme.fonts.sansMedium }}>
                  Building from your closet isn't available yet
                </AppText>
              </View>
              <AppText tone="subtle" variant="metadata">
                Add a few more pieces to your closet and I can build entire outfits from what you own. You&apos;re missing{' '}
                {joinWithAnd(readiness.missing)}. For now, Guided and Anchors can still suggest new pieces alongside what you have.
              </AppText>
            </View>
            <ClosetReadinessTracker progress={readiness.progress} />
          </View>
        ) : readiness === null ? (
          <View style={{ alignItems: 'center', paddingVertical: spacing.md }}>
            <VestureOrbit size="small" />
          </View>
        ) : null}

        {buildError ? (
          <AppText variant="secondaryBody" style={{ color: theme.colors.danger, textAlign: 'center' }}>{buildError}</AppText>
        ) : null}

      </ScrollView>

      {pickerVisible ? (
        <WardrobePickerSheet
          mode="browse"
          value={collectionId ?? null}
          onSelect={(id) => setCollectionId(id)}
          onClose={() => setPickerVisible(false)}
          onManageWardrobes={() => { setPickerVisible(false); setManagerVisible(true); }}
        />
      ) : null}
      {managerVisible ? (
        <WardrobeManagerSheet onClose={() => setManagerVisible(false)} />
      ) : null}

      {/* Fixed CTA */}
      <View style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        backgroundColor: theme.colors.background,
        borderTopWidth: 1,
        borderTopColor: theme.colors.border,
        paddingHorizontal: spacing.lg,
        paddingBottom: spacing.lg,
        paddingTop: spacing.sm,
      }}>
        <PrimaryButton
          label={isBuilding ? 'Curating your travel wardrobe' : 'Build my travel wardrobe'}
          loading={isBuilding}
          icon="arrow-right"
          onPress={() => void handleBuild()}
        />
      </View>

      {showFloatingBack && <FloatingBackButton />}
    </SafeAreaView>
  );
}
