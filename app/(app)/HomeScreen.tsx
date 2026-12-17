import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { FashionTrendReportModal } from '@/components/cards/fashion-trend-report-modal';
import { HomeOutfitHeroContent, HomePlaceholderHeroContent } from '@/components/cards/HomeCards';
import { HomeHeroScrim } from '@/components/cards/HomeHeroScrim';
import { MorningWearReminderSheet } from '@/components/cards/morning-wear-reminder-sheet';
import { WearConfirmationChecklist } from '@/components/cards/wear-confirmation-checklist';
import { WeekPickerModal } from '@/components/week/week-picker-modal';
import { WeatherForecastModal } from '@/components/weather/weather-forecast-modal';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Wordmark } from '@/components/ui/wordmark';
import { useToast } from '@/components/ui/toast-provider';
import { hapticSaveSuccess } from '@/lib/haptics';
import { fontFamilies, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import { useMatchSensitivity } from '@/hooks/use-match-sensitivity';
import type { ImmersiveViewerLook } from '@/components/ui/immersive-outfit-viewer';
import { formatTemperature, formatTemperatureRangeCompact } from '@/lib/temperature-format';
import { shouldShowStylingHint } from '@/lib/home-weather-hint';
import { assignClosetOutfitToWeekDay } from '@/lib/closet-outfit-storage';
import { carouselIndexForViewerIndex, viewerIndexForSlide, viewerSlides } from '@/lib/home-carousel-viewer';
import { buildHomeOutfitContextLine, countUnmatchedEssentialPieces } from '@/lib/home-outfit-context';
import { joinMetadata } from '@/lib/look-provenance';
import type { HomeOutfitCandidate } from '@/lib/home-outfit-selection';
import { assignOutfitToWeekDay } from '@/lib/week-plan-storage';
import { openProfileMenu } from '@/lib/profile-menu-bridge';
import { splashShrinkOverlay } from '@/lib/splash-shrink-overlay';
import { formatShortDate } from '@/lib/garment-care/availability-captions';
import { HOME_HEADER_WORDMARK_CONSTANTS } from './home-header-logo-constants';
import { useFashionTrendReport } from './useFashionTrendReport';
import { useHomeData } from './useHomeData';
import { useMorningWearReminder } from './useMorningWearReminder';

// ── Screen ─────────────────────────────────────────────────────────────────────

// Sketches are 1024×1536 (2:3). The hero is full-bleed at screen width, so
// its height is driven by that aspect (width × 1.5) — the previous
// viewport-fraction sizing (68% of the visible viewport) made the
// container wider than 2:3 on phones, so contentFit="cover" cropped
// ~25% of the figure's height (footwear first). The 440–660pt bounds from
// the old sizing are kept as a clamp.
const HERO_MIN_HEIGHT = 440;
const HERO_MAX_HEIGHT = 660;
const HERO_ASPECT = 1.5; // 1536 / 1024
/** Visible diameter of the header's profile avatar -- 34pt visual, lifted to the 44pt touch-target floor by hitSlop (interaction contract). */
const AVATAR_SIZE = 34;

export function HomeScreen() {
  const { weather, weatherLoading, weatherError, profile, homeOutfit, isHomeOutfitResolved, forecastByDayKey, refreshHomeOutfit, closetItems } = useHomeData();
  const matchSensitivity = useMatchSensitivity();
  const { theme } = useTheme();
  const trendReport = useFashionTrendReport();
  const { showToast } = useToast();
  const viewer = useImmersiveViewer();
  const morningReminder = useMorningWearReminder();
  const { width: windowWidth } = useWindowDimensions();
  // 2:3 aspect (see the HERO_ASPECT comment above) — full silhouette,
  // footwear included, with no cover-crop on phones. windowWidth is the
  // hero's own width (full-bleed), so this is known synchronously.
  const heroHeight = Math.max(HERO_MIN_HEIGHT, Math.min(HERO_MAX_HEIGHT, windowWidth * HERO_ASPECT));
  // Minimal date/occasion typography in the hero (DESIGN.md's Home screen brief) -- computed once per render, not stored in state, since "today" never needs to update within a single screen session.
  const todayLabel = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const weatherLabel = weather ? `${formatTemperature(weather.temperatureC, profile.temperatureUnit)} · ${weather.summary}` : null;
  const [forecastVisible, setForecastVisible] = useState(false);
  // The curated slide awaiting a week day in the "Add to planner" picker.
  const [weekPickerCandidate, setWeekPickerCandidate] = useState<HomeOutfitCandidate | null>(null);
  // Project Rotation Daily Cycle package — the reminder sheet never
  // interrupts another Home modal, the immersive viewer, or its own
  // "Yes" checklist (which replaces it, rather than stacking on top).
  const canShowMorningReminder =
    morningReminder.target != null &&
    !morningReminder.checklistOpen &&
    !forecastVisible &&
    !weekPickerCandidate &&
    !trendReport.isOpen &&
    !viewer.isOpen;

  // Which candidate is showing in the carousel state — swipe or the
  // secondary action both advance this. Reset whenever the resolved
  // selection itself changes (a fresh refocus resolution, a different
  // number of candidates) so a stale index never points past the new list.
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [heroWidth, setHeroWidth] = useState(0);
  const heroScrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    setCarouselIndex(0);
    heroScrollRef.current?.scrollTo({ x: 0, animated: false });
  }, [homeOutfit]);

  function handleHeroScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    if (heroWidth <= 0) return;
    setCarouselIndex(Math.round(e.nativeEvent.contentOffset.x / heroWidth));
  }

  function handleWearThis(outfit: HomeOutfitCandidate) {
    hapticSaveSuccess();
    showToast(`Wearing "${outfit.title}" today.`);
  }

  /** Per-slide date/weather line — follows the slide, never a hardcoded "today". */
  function slideDateLabel(outfit: HomeOutfitCandidate): string {
    return outfit.dateLabel ?? todayLabel;
  }

  function slideWeatherLabel(outfit: HomeOutfitCandidate): string | null {
    if (outfit.kind === 'curated' || outfit.kind === 'today') return weatherLabel;
    const forecast = outfit.dayKey ? forecastByDayKey[outfit.dayKey] : undefined;
    if (!forecast) return null;
    return formatTemperatureRangeCompact(forecast.highTempC, forecast.lowTempC, profile.temperatureUnit);
  }

  /** Per-slide actions by kind: today wears/changes, upcoming views/changes, curated wears/adds-to-planner. */
  function slidePrimaryLabel(outfit: HomeOutfitCandidate): string {
    return outfit.kind === 'upcoming' ? 'View outfit' : 'Wear this';
  }

  function handleSlidePrimary(outfit: HomeOutfitCandidate) {
    if (outfit.kind === 'upcoming') {
      if (outfit.detailHref) router.push(outfit.detailHref);
      else router.push('/week');
      return;
    }
    handleWearThis(outfit);
  }

  function slideSecondaryLabel(outfit: HomeOutfitCandidate): string {
    return outfit.kind === 'curated' ? 'Add to planner' : 'Change plan';
  }

  function handleSlideSecondary(outfit: HomeOutfitCandidate) {
    if (outfit.kind === 'curated') {
      setWeekPickerCandidate(outfit);
      return;
    }
    router.push('/week');
  }

  async function handleAssignToWeek(dayKey: string, dayLabel: string) {
    const candidate = weekPickerCandidate;
    setWeekPickerCandidate(null);
    if (!candidate?.assignable) return;
    try {
      if (candidate.assignable.source === 'create-a-look') {
        const saved = candidate.assignable.saved;
        await assignOutfitToWeekDay(dayKey, dayLabel, saved.input, saved.recommendation, saved.requestId);
      } else {
        const saved = candidate.assignable.saved;
        await assignClosetOutfitToWeekDay(dayKey, dayLabel, saved.formality, saved.outfit);
      }
      showToast(`Added to ${dayLabel}.`);
      // The newly planned day belongs in the hero carousel now.
      await refreshHomeOutfit();
    } catch {
      showToast('Could not add this outfit to your week.', 'error');
    }
  }
  // Hidden while the root layout's splash-to-Home shrink overlay is still
  // animating on top of this exact spot — otherwise both logos show at once.
  const isShrinkOverlayActive = useSyncExternalStore(splashShrinkOverlay.subscribe, splashShrinkOverlay.getSnapshot);

  // Home's content height changes at several independent points as async data
  // resolves (the hero outfit resolving, weather loading) — including on
  // every refocus. A stale scroll offset relative to shorter new content
  // can leave the viewport stuck past the end with no way to scroll back —
  // same class of bug fixed on the Haircut Planner and Generate Outfits screens.
  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [isHomeOutfitResolved, weatherLoading]);

  // Slides for the hero carousel — both states are lists now (planned: up
  // to 7, curated: up to 5); the placeholder state renders separately.
  const heroSlides: HomeOutfitCandidate[] =
    homeOutfit?.state === 'planned' || homeOutfit?.state === 'carousel' ? homeOutfit.outfits : [];
  // Package 06 (#5, #17, #16): one honest context line per slide — why the
  // look is here (planned vs a resurfaced favourite), a season-framing
  // conflict with today, and how many essential pieces have no closet match
  // (the same resolver Outfit Details uses; nothing claimed before the
  // closet has loaded). See lib/home-outfit-context.ts.
  const currentSeason = weather?.season ?? null;
  const contextLineBySlideId = useMemo(
    () =>
      new Map(
        heroSlides.map((slide) => [
          slide.id,
          buildHomeOutfitContextLine({
            kind: slide.kind,
            lookSeason: slide.lookSeason,
            currentSeason,
            unmatchedEssentialCount: countUnmatchedEssentialPieces({
              recommendation: slide.recommendation,
              closetItems,
              anchorDescription: slide.anchorDescription,
              anchorClosetItemId: slide.anchorClosetItemId,
              sensitivity: matchSensitivity,
            }),
          }),
        ]),
      ),
    // heroSlides is derived from homeOutfit on every render; homeOutfit is the real identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [homeOutfit, closetItems, currentSeason, matchSensitivity],
  );
  const heroLooks: ImmersiveViewerLook[] = viewerSlides(heroSlides)
    .map((o) => ({
      id: o.id,
      imageUrl: o.sketchImageUrl!,
      accessibilityLabel: o.title,
      detail: { title: o.title, subtitle: joinMetadata([slideDateLabel(o), contextLineBySlideId.get(o.id)]), whyItWorks: o.subtitle },
      actions: [
        {
          key: 'wear-this',
          label: 'Wear this',
          icon: 'check-circle' as const,
          onPress: () => handleWearThis(o),
        },
      ],
      detailHref: o.detailHref ?? undefined,
    }));
  const currentSlide = heroSlides[carouselIndex];

  return (
    <AppScreen scrollable scrollRef={scrollRef} avoidsKeyboard={false}>
      <View style={{ gap: spacing.xl, paddingBottom: spacing.xl }}>

        {/* Header — restrained: the wordmark (centered, a declared brand-
            moment exception to the grid's left-alignment default) plus the
            profile entry point. Deliberately compact so the hero below
            claims the bulk of the initial viewport. Size/position kept in
            lockstep with the root layout's splash-to-Home shrink transition
            via shared constants (home-header-logo-constants.ts), not a
            runtime measurement. */}
        <View
          style={{
            height: HOME_HEADER_WORDMARK_CONSTANTS.rowHeight,
            justifyContent: 'center',
            // Replaces part of the outer stack's uniform `gap: spacing.xl`
            // between this header and the hero with the header's own,
            // smaller bottomPadding -- gap and margin stack in flexbox, so
            // this nets out to exactly bottomPadding of trailing space
            // rather than bottomPadding + spacing.xl.
            marginBottom: HOME_HEADER_WORDMARK_CONSTANTS.bottomPadding - spacing.xl,
          }}>
          <View style={{ alignItems: 'center', opacity: isShrinkOverlayActive ? 0 : 1 }}>
            <Wordmark size={HOME_HEADER_WORDMARK_CONSTANTS.fontSize} />
          </View>
          <PressableScale
            scaleOnPress={false}
            accessibilityRole="button"
            accessibilityLabel="Open profile and settings menu"
            onPress={openProfileMenu}
            hitSlop={5}
            containerStyle={{
              position: 'absolute',
              right: 0,
              top: (HOME_HEADER_WORDMARK_CONSTANTS.rowHeight - AVATAR_SIZE) / 2,
            }}
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: radius.pill,
              borderWidth: 1,
              height: AVATAR_SIZE,
              justifyContent: 'center',
              overflow: 'hidden',
              width: AVATAR_SIZE,
            }}>
            {profile.headshotImageUrl ? (
              <Image
                accessibilityIgnoresInvertColors
                source={{ uri: profile.headshotImageUrl }}
                style={{ height: '100%', width: '100%' }}
                contentFit="cover"
                contentPosition="top"
              />
            ) : (
              <AppIcon color={theme.colors.text} name="person" size={16} />
            )}
          </PressableScale>
        </View>

        {/* Hero — the week's planned outfits (or, when nothing is planned,
            the best-matching saved outfits), truly full-bleed (DESIGN.md's
            grid system: full-bleed imagery extends to the physical screen
            edge, never a near-zero approximation) via a negative margin
            canceling AppScreen's own content margin, sized to the 2:3
            sketch aspect (heroHeight, computed above from screen width).
            Three states from lib/home-outfit-selection.ts: planned /
            carousel (both swipeable slide lists) / placeholder. No longer
            a single Pressable to /create-look — the outfit itself now
            drives the content, with its own explicit actions, rather than
            the whole card being one generic CTA. */}
        <View style={{ marginHorizontal: -spacing.lg, overflow: 'hidden', height: heroHeight }} onLayout={(e) => setHeroWidth(e.nativeEvent.layout.width)}>
          <View style={[StyleSheet.absoluteFillObject, { backgroundColor: theme.colors.onImageCanvas }]} />

          {!isHomeOutfitResolved || !homeOutfit ? null : homeOutfit.state === 'placeholder' ? (
            <>
              <Image
                contentFit="cover"
                source={
                  profile.gender === 'woman'
                    ? require('../../assets/images/defaultoutfit-female.jpg')
                    : require('../../assets/images/defaultoutfit.png')
                }
                style={StyleSheet.absoluteFillObject}
              />
              <HomeHeroScrim showTopBand={false} />
              <HomePlaceholderHeroContent
                onPress={() => router.push({ pathname: '/create-look', params: { fresh: String(Date.now()) } })}
              />
            </>
          ) : (
            <>
              <ScrollView
                ref={heroScrollRef}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                scrollEventThrottle={16}
                onScroll={handleHeroScroll}
                style={StyleSheet.absoluteFillObject}>
                {heroSlides.map((outfit) => {
                  return (
                    <View key={outfit.id} style={{ width: heroWidth || undefined, height: heroHeight }}>
                      {outfit.sketchImageUrl ? (
                        <PressableScale
                          scaleOnPress={false}
                          accessibilityRole="imagebutton"
                          accessibilityLabel={`View "${outfit.title}" full screen`}
                          containerStyle={StyleSheet.absoluteFillObject}
                          style={StyleSheet.absoluteFillObject}
                          onPress={() => {
                            // Selection continuity (#12 guard, lib/home-carousel-viewer.ts):
                            // viewer and carousel indices are related by look id.
                            viewer.open({
                              looks: heroLooks,
                              initialIndex: viewerIndexForSlide(heroSlides, outfit.id),
                              onIndexChange: (i) => {
                                const slideIndex = carouselIndexForViewerIndex(heroSlides, i);
                                if (slideIndex == null) return;
                                setCarouselIndex(slideIndex);
                                heroScrollRef.current?.scrollTo({ x: slideIndex * heroWidth, animated: false });
                              },
                            });
                          }}>
                          <Image contentFit="cover" source={{ uri: outfit.sketchImageUrl }} style={StyleSheet.absoluteFillObject} />
                        </PressableScale>
                      ) : (
                        <Image
                          contentFit="cover"
                          source={profile.gender === 'woman' ? require('../../assets/images/defaultoutfit-female.jpg') : require('../../assets/images/defaultoutfit.png')}
                          style={StyleSheet.absoluteFillObject}
                        />
                      )}
                    </View>
                  );
                })}
              </ScrollView>
              {/* Package 06 (#1): a graduated scrim behind the text and the
                  position dots only, replacing the flat full-frame wash
                  that muted the whole illustration. */}
              <HomeHeroScrim showTopBand={heroSlides.length > 1} />
              {heroSlides.length > 1 ? (
                <View style={{ position: 'absolute', top: spacing.md, right: spacing.md, flexDirection: 'row', gap: spacing.xs }}>
                  {heroSlides.map((outfit, i) => (
                    <View
                      key={outfit.id}
                      // Round 3: nudged from 6pt/0.4 inactive, same as Closet
                      // Item Detail's matching carousel dots.
                      style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: theme.colors.onImageText, opacity: i === carouselIndex ? 0.95 : 0.45 }}
                    />
                  ))}
                </View>
              ) : null}
              {/* Project Swiss Round 3 (ER03/immersive-viewer discoverability):
                  the same discreet "expand" affordance Closet Item Detail
                  already uses for its own full-screen viewer (same icon,
                  same opacity, same corner-badge treatment) — nothing
                  invites the tap otherwise, since the hero's own primary
                  tap target (its title) already opens Outfit Details, not
                  the viewer. Top-left so it never collides with the
                  carousel position dots (top-right, shown only when there
                  is more than one slide). Decorative only — the real tap
                  target is still the whole image (PressableScale below),
                  not this icon specifically. */}
              {currentSlide?.sketchImageUrl ? (
                <View
                  pointerEvents="none"
                  style={{ position: 'absolute', top: spacing.md, left: spacing.md, opacity: 0.5 }}>
                  <AppIcon color={theme.colors.onImageText} name="expand" size={20} />
                </View>
              ) : null}
              {currentSlide ? (
                <HomeOutfitHeroContent
                  dateLabel={slideDateLabel(currentSlide)}
                  weatherLabel={slideWeatherLabel(currentSlide)}
                  onWeatherPress={() => setForecastVisible(true)}
                  title={currentSlide.title}
                  contextLine={contextLineBySlideId.get(currentSlide.id)}
                  detailHref={currentSlide.detailHref}
                  onWearThis={() => handleSlidePrimary(currentSlide)}
                  primaryActionLabel={slidePrimaryLabel(currentSlide)}
                  onSecondaryAction={() => handleSlideSecondary(currentSlide)}
                  secondaryActionLabel={slideSecondaryLabel(currentSlide)}
                />
              ) : null}
            </>
          )}
        </View>

        {/* Weather-driven styling note — a concise editorial line, not a
            card (DESIGN.md: weather should provide context, never dominate
            the interface). shouldShowStylingHint (lib/home-weather-hint.ts)
            gates this on genuinely notable weather (precipitation, a real
            temperature outlier) — weather.stylingHint itself is always
            non-empty (it also feeds outfit-generation prompt context) but
            was showing a generic seasonal truism every single day, a real
            physical-device report. Full forecast detail stays a tap away
            via the hero's own date/weather line. "Build From My Closet"
            and "Ask a Stylist" live in the global Create sheet now, not as
            cards here. */}
        {!weatherLoading && weather?.stylingHint && shouldShowStylingHint(weather) ? (
          <View style={{ borderLeftColor: theme.colors.border, borderLeftWidth: 2, paddingLeft: spacing.md }}>
            <AppText tone="muted" style={{ fontFamily: fontFamilies.italic }}>
              &quot;{weather.stylingHint}&quot;
            </AppText>
          </View>
        ) : !weatherLoading && !weather && weatherError ? (
          // Project Swiss ER01: tone="muted" — a real error message, not decoration.
          <AppText variant="secondaryBody" tone="muted">{weatherError}</AppText>
        ) : null}

        {/* "Coming up" lived here until the planned carousel (Item 3) — the
            hero now IS the week's planned outfits, with full imagery, dates
            and actions, so the read-only two-row preview would only
            duplicate the carousel's slides in a lesser form. Removed, not
            kept alongside.

            Package 06 (#6): the trend report opens a sheet, so it reads as
            what it is — a hairline-divided navigation row with a chevron
            (the profile menu's row pattern), not a centred label that
            could be a heading. A new report says "New" in words rather than
            an unlabeled dot. Behaviour unchanged.
            (#7, #9, #10): the decorative 1pt vertical line and "Est. 2026"
            footer that trailed below it are removed — Home ends on its last
            piece of real content. Nothing was added in their place: no
            other existing content earns a spot here (DESIGN.md's Home
            brief; no invented modules). */}
        <PressableScale
          scaleOnPress={false}
          accessibilityRole="button"
          accessibilityLabel={trendReport.isNewReport ? 'Fashion trend report, new' : 'Fashion trend report'}
          accessibilityHint="Opens this season's trends and colours"
          onPress={() => void trendReport.open()}
          style={{
            alignItems: 'center',
            borderBottomColor: theme.colors.border,
            borderBottomWidth: 1,
            borderTopColor: theme.colors.border,
            borderTopWidth: 1,
            flexDirection: 'row',
            gap: spacing.md,
            minHeight: 52,
            paddingVertical: spacing.md,
          }}>
          <AppText style={{ flex: 1 }}>Fashion trend report</AppText>
          {trendReport.isNewReport ? (
            <AppText variant="metadata" tone="muted">New</AppText>
          ) : null}
          <AppIcon color={theme.colors.subtleText} name="chevron-right" size={14} />
        </PressableScale>

      </View>

      <FashionTrendReportModal
        visible={trendReport.isOpen}
        isLoading={trendReport.isLoading}
        isGenerating={trendReport.isGenerating}
        trends={trendReport.trends}
        isStale={trendReport.isStale}
        error={trendReport.error}
        onClose={trendReport.close}
        onSetTrendFeedback={trendReport.setTrendFeedback}
        isLoadingColors={trendReport.isLoadingColors}
        isGeneratingColors={trendReport.isGeneratingColors}
        colors={trendReport.colors}
        colorsError={trendReport.colorsError}
        onSetColorFeedback={trendReport.setColorFeedback}
      />

      <WeatherForecastModal
        visible={forecastVisible}
        onClose={() => setForecastVisible(false)}
      />

      <WeekPickerModal
        visible={Boolean(weekPickerCandidate)}
        onClose={() => setWeekPickerCandidate(null)}
        onSelectDay={handleAssignToWeek}
      />

      {morningReminder.target ? (
        <MorningWearReminderSheet
          visible={canShowMorningReminder}
          yesterdayDayKey={morningReminder.target.dayKey}
          outfitTitle={morningReminder.target.outfitTitle}
          sketchStatus={morningReminder.target.sketchStatus}
          sketchImageUrl={morningReminder.target.sketchImageUrl}
          onYes={morningReminder.openYesChecklist}
          onNo={() => void morningReminder.recordNo()}
          onNotNow={() => void morningReminder.dismissNotNow()}
        />
      ) : null}

      {morningReminder.target && morningReminder.checklistOpen ? (
        <WearConfirmationChecklist
          visible
          dayLabel={formatShortDate(morningReminder.target.dayKey)}
          outfitLabel={morningReminder.target.outfitTitle}
          initialPieces={morningReminder.target.pieces}
          closetItems={morningReminder.closetPool}
          onClose={morningReminder.closeChecklist}
          onConfirm={morningReminder.submitChecklist}
        />
      ) : null}
    </AppScreen>
  );
}
