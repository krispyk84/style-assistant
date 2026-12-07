import { Image } from 'expo-image';
import { Link, router } from 'expo-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/app-icon';
import { FashionTrendReportModal } from '@/components/cards/fashion-trend-report-modal';
import { HomeOutfitHeroContent, HomePlaceholderHeroContent } from '@/components/cards/HomeCards';
import { GeneratedSketchPanel } from '@/components/generated/GeneratedSketchPanel';
import { WEEK_THUMBNAIL_WIDTH, WeekDateColumn } from '@/components/cards/week-row-primitives';
import { WeatherForecastModal } from '@/components/weather/weather-forecast-modal';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Wordmark } from '@/components/ui/wordmark';
import { useToast } from '@/components/ui/toast-provider';
import { hapticSaveSuccess } from '@/lib/haptics';
import { fontFamilies, motion, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import type { ImmersiveViewerLook } from '@/components/ui/immersive-outfit-viewer';
import { formatTemperature } from '@/lib/temperature-format';
import { formatTierLabel } from '@/lib/outfit-utils';
import { openProfileMenu } from '@/lib/profile-menu-bridge';
import { splashShrinkOverlay } from '@/lib/splash-shrink-overlay';
import { HOME_HEADER_WORDMARK_CONSTANTS } from './home-header-logo-constants';
import { useFashionTrendReport } from './useFashionTrendReport';
import { useHomeData } from './useHomeData';
import { useUpcomingWeekPreview } from './useUpcomingWeekPreview';

// ── Screen ─────────────────────────────────────────────────────────────────────

// Mirrors app/(app)/_layout.tsx's tabBarStyle.height -- the tab bar is native
// chrome outside this screen's own layout, so computing the hero against the
// true visible viewport (DESIGN.md: "~60-75% of the content viewport, excludes
// status bar/tab bar chrome") has to subtract it explicitly.
const TAB_BAR_HEIGHT = 88;
const HERO_VIEWPORT_FRACTION = 0.68;
const HERO_MIN_HEIGHT = 440;
const HERO_MAX_HEIGHT = 660;
/** Visible diameter of the header's profile avatar -- 34pt visual, lifted to the 44pt touch-target floor by hitSlop (interaction contract). */
const AVATAR_SIZE = 34;

export function HomeScreen() {
  const { weather, weatherLoading, weatherError, profile, homeOutfit, isHomeOutfitResolved } = useHomeData();
  const upcomingWeekDays = useUpcomingWeekPreview();
  const { theme } = useTheme();
  const trendReport = useFashionTrendReport();
  const { showToast } = useToast();
  const viewer = useImmersiveViewer();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const availableViewportHeight = windowHeight - insets.top - insets.bottom - TAB_BAR_HEIGHT - HOME_HEADER_WORDMARK_CONSTANTS.rowHeight;
  const heroHeight = Math.max(HERO_MIN_HEIGHT, Math.min(HERO_MAX_HEIGHT, availableViewportHeight * HERO_VIEWPORT_FRACTION));
  // Minimal date/occasion typography in the hero (DESIGN.md's Home screen brief) -- computed once per render, not stored in state, since "today" never needs to update within a single screen session.
  const todayLabel = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const weatherLabel = weather ? `${formatTemperature(weather.temperatureC, profile.temperatureUnit)} · ${weather.summary}` : null;
  const [forecastVisible, setForecastVisible] = useState(false);

  // Which candidate is showing in the carousel state — swipe or the "See
  // another match" button both advance this. Reset whenever the resolved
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

  function handleSeeAnotherMatch() {
    if (homeOutfit?.state !== 'carousel' || homeOutfit.outfits.length <= 1) return;
    const next = (carouselIndex + 1) % homeOutfit.outfits.length;
    setCarouselIndex(next);
    heroScrollRef.current?.scrollTo({ x: next * heroWidth, animated: true });
  }
  // Hidden while the root layout's splash-to-Home shrink overlay is still
  // animating on top of this exact spot — otherwise both logos show at once.
  const isShrinkOverlayActive = useSyncExternalStore(splashShrinkOverlay.subscribe, splashShrinkOverlay.getSnapshot);

  // Home's content height changes at several independent points as async data
  // resolves (the hero outfit resolving, weather loading, the upcoming-week
  // preview populating) — including on every refocus. A stale scroll offset
  // relative to shorter new content can leave the viewport stuck past the end
  // with no way to scroll back — same class of bug fixed on the Haircut
  // Planner and Generate Outfits screens.
  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [isHomeOutfitResolved, weatherLoading, upcomingWeekDays]);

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
        <View style={{ height: HOME_HEADER_WORDMARK_CONSTANTS.rowHeight, justifyContent: 'center' }}>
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

        {/* Hero — today's outfit, truly full-bleed (DESIGN.md's grid system:
            full-bleed imagery extends to the physical screen edge, never a
            near-zero approximation) via a negative margin canceling
            AppScreen's own content margin, sized to ~68% of the real visible
            viewport (heroHeight, computed above net of safe-area/tab-bar
            chrome). Three states from lib/home-outfit-selection.ts: planned /
            carousel (swipeable) / placeholder. No longer a single Pressable
            to /create-look — the outfit itself now drives the content, with
            its own explicit actions, rather than the whole card being one
            generic CTA. */}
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
              <View style={[StyleSheet.absoluteFillObject, { backgroundColor: theme.colors.imageScrim }]} />
              <HomePlaceholderHeroContent
                onPress={() => router.push({ pathname: '/create-look', params: { fresh: String(Date.now()) } })}
              />
            </>
          ) : homeOutfit.state === 'planned' ? (
            <>
              {homeOutfit.outfit.sketchImageUrl ? (
                <PressableScale
                  scaleOnPress={false}
                  accessibilityRole="imagebutton"
                  accessibilityLabel={`View "${homeOutfit.outfit.title}" full screen`}
                  containerStyle={StyleSheet.absoluteFillObject}
                  style={StyleSheet.absoluteFillObject}
                  onPress={() =>
                    viewer.open({
                      looks: [
                        {
                          id: 'home-planned',
                          imageUrl: homeOutfit.outfit.sketchImageUrl!,
                          accessibilityLabel: homeOutfit.outfit.title,
                          detail: { title: homeOutfit.outfit.title, subtitle: todayLabel, whyItWorks: homeOutfit.outfit.subtitle },
                          actions: [
                            {
                              key: 'wear-this',
                              label: 'Wear this',
                              icon: 'check-circle',
                              onPress: () => { hapticSaveSuccess(); showToast(`Wearing "${homeOutfit.outfit.title}" today.`); },
                            },
                          ],
                          // Home's hero is a thumbnail only — no inline
                          // garment breakdown here — so "Outfit details"
                          // from the viewer genuinely navigates, reusing
                          // the same href the hero's own title already
                          // links to.
                          detailHref: homeOutfit.outfit.detailHref ?? undefined,
                        },
                      ],
                    })
                  }>
                  <Image contentFit="cover" source={{ uri: homeOutfit.outfit.sketchImageUrl }} style={StyleSheet.absoluteFillObject} transition={motion.duration.crossfade} />
                </PressableScale>
              ) : (
                <Image
                  contentFit="cover"
                  source={profile.gender === 'woman' ? require('../../assets/images/defaultoutfit-female.jpg') : require('../../assets/images/defaultoutfit.png')}
                  style={StyleSheet.absoluteFillObject}
                  transition={motion.duration.crossfade}
                />
              )}
              <View style={[StyleSheet.absoluteFillObject, { backgroundColor: theme.colors.imageScrim }]} pointerEvents="none" />
              <HomeOutfitHeroContent
                dateLabel={todayLabel}
                weatherLabel={weatherLabel}
                onWeatherPress={() => setForecastVisible(true)}
                title={homeOutfit.outfit.title}
                subtitle={homeOutfit.outfit.subtitle}
                detailHref={homeOutfit.outfit.detailHref}
                onWearThis={() => { hapticSaveSuccess(); showToast(`Wearing "${homeOutfit.outfit.title}" today.`); }}
                onSecondaryAction={() => router.push('/week')}
                secondaryActionLabel="Change plan"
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
                {homeOutfit.outfits.map((outfit) => {
                  const carouselLooks: ImmersiveViewerLook[] = homeOutfit.outfits
                    .filter((o) => Boolean(o.sketchImageUrl))
                    .map((o) => ({
                      id: o.id,
                      imageUrl: o.sketchImageUrl!,
                      accessibilityLabel: o.title,
                      detail: { title: o.title, subtitle: todayLabel, whyItWorks: o.subtitle },
                      actions: [
                        {
                          key: 'wear-this',
                          label: 'Wear this',
                          icon: 'check-circle' as const,
                          onPress: () => { hapticSaveSuccess(); showToast(`Wearing "${o.title}" today.`); },
                        },
                      ],
                      detailHref: o.detailHref ?? undefined,
                    }));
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
                            const index = carouselLooks.findIndex((look) => look.id === outfit.id);
                            viewer.open({
                              looks: carouselLooks,
                              initialIndex: Math.max(0, index),
                              onIndexChange: (i) => {
                                setCarouselIndex(i);
                                heroScrollRef.current?.scrollTo({ x: i * heroWidth, animated: false });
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
              <View style={[StyleSheet.absoluteFillObject, { backgroundColor: theme.colors.imageScrim }]} pointerEvents="none" />
              {homeOutfit.outfits.length > 1 ? (
                <View style={{ position: 'absolute', top: spacing.md, right: spacing.md, flexDirection: 'row', gap: spacing.xs }}>
                  {homeOutfit.outfits.map((outfit, i) => (
                    <View
                      key={outfit.id}
                      style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.colors.onImageText, opacity: i === carouselIndex ? 0.95 : 0.4 }}
                    />
                  ))}
                </View>
              ) : null}
              {homeOutfit.outfits[carouselIndex] ? (
                <HomeOutfitHeroContent
                  dateLabel={todayLabel}
                  weatherLabel={weatherLabel}
                  onWeatherPress={() => setForecastVisible(true)}
                  title={homeOutfit.outfits[carouselIndex]!.title}
                  subtitle={homeOutfit.outfits[carouselIndex]!.subtitle}
                  detailHref={homeOutfit.outfits[carouselIndex]!.detailHref}
                  onWearThis={() => { hapticSaveSuccess(); showToast(`Wearing "${homeOutfit.outfits[carouselIndex]!.title}" today.`); }}
                  onSecondaryAction={handleSeeAnotherMatch}
                  secondaryActionLabel="Another look"
                />
              ) : null}
            </>
          )}
        </View>

        {/* Weather-driven styling note — a concise editorial line, not a
            card (DESIGN.md: weather should provide context, never dominate
            the interface). Only shown when there's an actual hint to give;
            full forecast detail stays a tap away via the hero's own
            date/weather line. "Build From My Closet" and "Ask a Stylist"
            live in the global Create sheet now, not as cards here. */}
        {!weatherLoading && weather?.stylingHint ? (
          <View style={{ borderLeftColor: theme.colors.border, borderLeftWidth: 2, paddingLeft: spacing.md }}>
            <AppText tone="muted" style={{ fontFamily: fontFamilies.italic }}>
              &quot;{weather.stylingHint}&quot;
            </AppText>
          </View>
        ) : !weatherLoading && !weather && weatherError ? (
          <AppText variant="secondaryBody" tone="subtle">{weatherError}</AppText>
        ) : null}

        {/* Upcoming planned outfits — a light read-only preview (see
            useUpcomingWeekPreview's own comment for why it doesn't reuse
            useWeekPlan directly), sharing Week's own date-column primitive
            so this reads as the same calendar, just glimpsed from Home. */}
        {upcomingWeekDays.length > 0 ? (
          <View style={{ gap: spacing.md }}>
            <AppText variant="itemTitle">Coming up</AppText>
            <View>
              {upcomingWeekDays.map((day, index) => (
                <Link key={day.dayKey} href="/week" asChild>
                  <PressableScale
                    scaleOnPress={false}
                    accessibilityRole="link">
                    {/* Plain View carries the row layout, not the animated node -- the Week row contract (DESIGN.md): a three-region row's flex styles never share a node with touch-animation styles. */}
                    <View
                      style={{
                        alignItems: 'center',
                        borderTopColor: theme.colors.border,
                        borderTopWidth: index === 0 ? 0 : 1,
                        flexDirection: 'row',
                        gap: spacing.md,
                        paddingVertical: spacing.sm,
                      }}>
                      <WeekDateColumn dayKey={day.dayKey} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <AppText numberOfLines={1}>{day.title}</AppText>
                        <AppText variant="metadata" tone="muted">{formatTierLabel(day.tierLabel)}</AppText>
                      </View>
                      {day.sketchImageUrl ? (
                        <View style={{ width: WEEK_THUMBNAIL_WIDTH, borderRadius: radius.md, overflow: 'hidden' }}>
                          <GeneratedSketchPanel mode="compact" status="ready" imageUrl={day.sketchImageUrl} aspectRatio={4 / 5} resizeMode="cover" />
                        </View>
                      ) : null}
                    </View>
                  </PressableScale>
                </Link>
              ))}
            </View>
          </View>
        ) : null}

        <PressableScale
          scaleOnPress={false}
          accessibilityRole="button"
          accessibilityLabel="Fashion trend report"
          accessibilityHint={trendReport.isNewReport ? 'New report available' : undefined}
          onPress={() => void trendReport.open()}
          hitSlop={7}
          style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs, justifyContent: 'center', paddingVertical: spacing.xs }}>
          {trendReport.isNewReport ? (
            <View style={{ backgroundColor: theme.colors.accent, borderRadius: 3, height: 6, width: 6 }} />
          ) : null}
          <AppText variant="label" style={{ color: theme.colors.accent }}>
            Fashion trend report
          </AppText>
        </PressableScale>

        {/* Footer */}
        <View style={{ alignItems: 'center', gap: spacing.sm, paddingTop: spacing.sm }}>
          <View style={{ width: 1, height: 40, backgroundColor: theme.colors.border }} />
          <AppText variant="metadata" tone="subtle">
            Est. 2026
          </AppText>
        </View>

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
    </AppScreen>
  );
}
