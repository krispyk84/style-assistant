import { useCallback, useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';

import { useAppSession } from '@/hooks/use-app-session';
import { useCurrentWeather } from '@/hooks/use-current-weather';
import { evaluateClosetReadiness, type ClosetReadiness } from '@/lib/closet-readiness';
import { primaryImageUrlForTile } from '@/lib/closet-item-images';
import { recordError } from '@/lib/crashlytics';
import { homeReadiness } from '@/lib/home-readiness';
import { resolveTodaysHomeOutfit, type HomeOutfitSelection } from '@/lib/home-outfit-selection';
import { loadNextSevenDayForecast, type WeekForecastDay } from '@/services/weather/current-weather-service';
import { closetService } from '@/services/closet';
import type { ClosetItem } from '@/types/closet';

// ── Constants ──────────────────────────────────────────────────────────────────

const CAROUSEL_INTERVAL_MS = 10000;

// ── Hook ───────────────────────────────────────────────────────────────────────

export function useHomeData() {
  const { weather, isLoading: weatherLoading, errorMessage: weatherError } = useCurrentWeather();
  const { profile } = useAppSession();

  const [homeOutfit, setHomeOutfit] = useState<HomeOutfitSelection | null>(null);
  const [isHomeOutfitResolved, setIsHomeOutfitResolved] = useState(false);
  // 7-day forecast by dayKey — the planned carousel's per-slide weather
  // line ("Fri 11 · 6°/1°"). Loads once per mount; failure just leaves
  // upcoming slides date-only (never blocks the hero).
  const [forecastByDayKey, setForecastByDayKey] = useState<Record<string, WeekForecastDay>>({});
  const [closetReadiness, setClosetReadiness] = useState<ClosetReadiness | null>(null);
  // The real closet, for the hero's closet-match context line (Package 06,
  // #16). Null until a load succeeds — the hero never makes a wearability
  // claim from a closet it has not actually read.
  const [closetItems, setClosetItems] = useState<ClosetItem[] | null>(null);
  const [closetCarouselImages, setClosetCarouselImages] = useState<string[]>([]);
  const [isClosetCarouselResolved, setIsClosetCarouselResolved] = useState(false);
  // Drives the "Generate from closet" card's own image carousel (unrelated to
  // the hero -- that one shows a single resolved outfit, not a slideshow).
  const [carouselTick, setCarouselTick] = useState(0);
  // Track focus so the carousel is skipped when on another tab
  const isFocusedRef = useRef(true);

  // Read via a ref inside resolveHomeOutfit (below) rather than as a
  // useFocusEffect dependency -- weather's own object identity can change
  // across renders independent of a real focus event, and this hook only
  // wants to react to genuine screen-focus transitions plus weather's
  // loading->loaded transition (handled by the separate effect below it).
  const weatherStateRef = useRef({ weather, weatherLoading });
  weatherStateRef.current = { weather, weatherLoading };

  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      return () => {
        isFocusedRef.current = false;
      };
    }, []),
  );

  const resolveHomeOutfit = useCallback(async () => {
    const { weather: currentWeather, weatherLoading: stillLoading } = weatherStateRef.current;
    if (stillLoading) return;
    try {
      const selection = await resolveTodaysHomeOutfit(currentWeather);
      // Both hero states are now slide lists (planned: up to 7, curated:
      // up to 5) — prefetch the first slide's image raced, the rest in the
      // background, the same way for both.
      const slides = selection.state === 'planned' || selection.state === 'carousel' ? selection.outfits : [];
      const imageUrl = slides[0]?.sketchImageUrl ?? null;
      if (imageUrl) {
        await Promise.race([Image.prefetch(imageUrl), new Promise<void>((resolve) => setTimeout(resolve, 1500))]);
      }
      // The remaining slides' images — prefetched in the background (not
      // raced/awaited, this shouldn't delay first paint) so swiping shows
      // an already-decoded image instead of a visible pop-in (DESIGN.md's
      // Motion & Interaction section: "Home's alternative looks transition
      // through a smooth crossfade").
      if (slides.length > 1) {
        const remainingUrls = slides.slice(1).map((outfit) => outfit.sketchImageUrl).filter((url): url is string => Boolean(url));
        if (remainingUrls.length > 0) {
          void Image.prefetch(remainingUrls).catch((error) => recordError(error, 'home_outfit_prefetch'));
        }
      }
      setHomeOutfit(selection);
    } catch (error) {
      recordError(error, 'home_outfit_selection');
      setHomeOutfit({ state: 'placeholder' });
    } finally {
      setIsHomeOutfitResolved(true);
    }
  }, []);

  // 7-day forecast for the per-slide weather line — once per mount, in
  // parallel with the outfit resolution; a failure (e.g. no location
  // permission) leaves upcoming slides date-only.
  useEffect(() => {
    let isMounted = true;
    void loadNextSevenDayForecast()
      .then((days) => {
        if (!isMounted) return;
        setForecastByDayKey(Object.fromEntries(days.map((day) => [day.dayKey, day])));
      })
      .catch(() => {
        // Forecast is a display bonus, never a blocker — leave the map empty.
      });
    return () => {
      isMounted = false;
    };
  }, []);

  // Initial resolution, once weather finishes its first load (or fails) --
  // the ranking uses current weather as a bonus signal when available.
  useEffect(() => {
    if (!weatherLoading) void resolveHomeOutfit();
  }, [weatherLoading, resolveHomeOutfit]);

  // Re-resolve on every return to this tab -- e.g. after planning today in
  // Week, or saving/deleting a favourite elsewhere. Also covers the initial
  // mount-as-focus case; resolveHomeOutfit no-ops via the ref check above if
  // weather hasn't loaded yet, and the effect above picks up the slack once
  // it does.
  useFocusEffect(
    useCallback(() => {
      void resolveHomeOutfit();
    }, [resolveHomeOutfit]),
  );

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      void closetService.getItems().then(async (response) => {
        if (!isMounted) return;
        if (!response.success || !response.data) return;

        setClosetReadiness(evaluateClosetReadiness(response.data.items));
        setClosetItems(response.data.items);

        // The carousel prefetches (and later displays) the 400px thumbnail
        // when one exists, not the full-resolution file — prefetching every
        // closet image at cold start was decoding the whole wardrobe at
        // full resolution (see lib/closet-item-images.ts).
        const urls = response.data.items
          .map((item) => primaryImageUrlForTile(item))
          .filter((url): url is string => Boolean(url));
        const shuffled = [...urls].sort(() => Math.random() - 0.5);

        if (shuffled.length > 0) {
          await Promise.race([
            Image.prefetch(shuffled[0]!),
            new Promise<void>((resolve) => setTimeout(resolve, 1500)),
          ]);
          if (shuffled.length > 1) {
            void Image.prefetch(shuffled.slice(1)).catch((error) => recordError(error, 'home_closet_carousel_prefetch'));
          }
        }

        if (!isMounted) return;
        setClosetCarouselImages(shuffled);
        setIsClosetCarouselResolved(true);
      }).catch((error) => {
        recordError(error, 'home_closet_carousel_load');
        // Mirrors the hero's own .catch(() => setIsHomeOutfitResolved(true)) above —
        // without this, a throw here would leave isClosetCarouselResolved stuck
        // false forever, which permanently blocks the splash overlay from hiding.
        if (isMounted) setIsClosetCarouselResolved(true);
      });
      return () => {
        isMounted = false;
      };
    }, []),
  );

  // One interval, started once, ticking for the lifetime of the screen —
  // the closet card indexes into its own image list with `tick % length`.
  useEffect(() => {
    const interval = setInterval(() => {
      if (!isFocusedRef.current) return;
      setCarouselTick((t) => t + 1);
    }, CAROUSEL_INTERVAL_MS);

    return () => clearInterval(interval);
  }, []);

  const closetCurrentImageUrl = closetCarouselImages.length
    ? closetCarouselImages[carouselTick % closetCarouselImages.length]!
    : null;

  // Publishes to the root layout's splash overlay (lib/home-readiness.ts) —
  // once every piece of Home's initial content has settled (hero outfit
  // resolved, closet carousel, weather resolved or failed), the splash can
  // safely hide without Home visibly popping pieces into place underneath it.
  useEffect(() => {
    if (isHomeOutfitResolved && isClosetCarouselResolved && !weatherLoading) {
      homeReadiness.setReady(true);
    }
  }, [isHomeOutfitResolved, isClosetCarouselResolved, weatherLoading]);

  return {
    weather,
    weatherLoading,
    weatherError,
    profile,
    homeOutfit,
    isHomeOutfitResolved,
    forecastByDayKey,
    // Re-resolve after an in-place change (e.g. adding a curated outfit
    // to the week from the hero) so the hero flips to the planned
    // carousel without waiting for the next tab focus.
    refreshHomeOutfit: resolveHomeOutfit,
    closetReadiness,
    closetItems,
    closetCurrentImageUrl,
    isClosetCarouselResolved,
  };
}
