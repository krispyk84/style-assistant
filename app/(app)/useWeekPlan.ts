import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { logAuthEvent } from '@/lib/auth-event-log';
import { loadClosetWeekPlan, loadSavedClosetOutfits, type ClosetWeekPlanItem } from '@/lib/closet-outfit-storage';
import { loadWeekPlan, replaceWeekPlan } from '@/lib/week-plan-storage';
import { loadSavedOutfits } from '@/lib/saved-outfits-storage';
import { withTimeout } from '@/lib/with-timeout';
import { outfitsService } from '@/services/outfits';
import { loadNextSevenDayForecast, type WeekForecastDay } from '@/services/weather/current-weather-service';
import type { WeekPlannedOutfit } from '@/types/style';

const OUTFIT_REFRESH_TIMEOUT_MS = 8000;

// ── Hook ───────────────────────────────────────────────────────────────────────

export function useWeekPlan() {
  const [items, setItems] = useState<WeekPlannedOutfit[]>([]);
  const [savedOutfitIds, setSavedOutfitIds] = useState<string[]>([]);
  const [forecastByDay, setForecastByDay] = useState<Record<string, WeekForecastDay>>({});
  const [isLoadingWeek, setIsLoadingWeek] = useState(true);
  const [closetItems, setClosetItems] = useState<ClosetWeekPlanItem[]>([]);
  const [closetSavedOutfitIds, setClosetSavedOutfitIds] = useState<string[]>([]);
  // Only the genuinely first load shows the full loading state — a refocus
  // with data already on screen refreshes silently in the background so
  // switching back into this tab never flickers back to a loading state.
  const hasLoadedOnceRef = useRef(false);

  // useFocusEffect runs ONLY when this screen gains focus, never when losing it.
  // Previously, useEffect([isFocused]) ran on BOTH focus gain and focus loss, creating
  // two concurrent hydrate() calls with racing isMounted closures that could drop state
  // updates and leave the screen stuck on the loading spinner.
  const hydrate = useCallback(() => {
    let isMounted = true;

    void (async function run() {
      if (!hasLoadedOnceRef.current) setIsLoadingWeek(true);
      try {
        const [nextItems, savedOutfits, forecast, nextClosetItems, savedClosetOutfits] = await Promise.all([
          loadWeekPlan(),
          loadSavedOutfits(),
          loadNextSevenDayForecast().catch(() => [] as WeekForecastDay[]),
          loadClosetWeekPlan(),
          loadSavedClosetOutfits(),
        ]);

        // Show what's already known immediately — the per-item network refresh
        // below (each outfit's latest sketch/recommendation) is a background
        // nice-to-have, not something worth blocking the screen on. Previously
        // isLoadingWeek only cleared in a `finally` AFTER that refresh finished,
        // so a single slow/stalled outfit request (no timeout on the fetch
        // itself) could leave the screen stuck on "Loading your week..."
        // indefinitely. Mirrors the same fix already applied in useFavouritesData.
        if (isMounted) {
          setItems(nextItems);
          setSavedOutfitIds(savedOutfits.map((item) => item.id));
          setForecastByDay(Object.fromEntries(forecast.map((day) => [day.dayKey, day])));
          setClosetItems(nextClosetItems);
          setClosetSavedOutfitIds(savedClosetOutfits.map((item) => item.id));
          setIsLoadingWeek(false);
          hasLoadedOnceRef.current = true;
        }

        const refreshedItems = await Promise.all(
          nextItems.map(async (item) => {
            try {
              const response = await withTimeout(
                outfitsService.getOutfitResult(item.requestId),
                OUTFIT_REFRESH_TIMEOUT_MS,
                `week-plan outfit refresh (${item.requestId})`,
              );

              if (!response.success || !response.data) {
                return item;
              }

              const latestRecommendation = response.data.recommendations.find(
                (recommendation) => recommendation.tier === item.recommendation.tier
              );

              if (!latestRecommendation) {
                return item;
              }

              // R4-D: adopt the live recommendation's sketch only when it is
              // actually local (file:// URL or sketchImagePath) — this is
              // what heals a row saved before the fix (its file:// pointer
              // was discarded at save time, but the local outfits table
              // still holds the sketch). When the live sketch is not local
              // (still pending, or a legacy cloud pointer), keep the
              // stored sketch fields untouched instead of downgrading a
              // ready local sketch to pending/null. The rest of the refresh
              // (input, pieces, titles) still applies either way.
              const liveHasLocalSketch =
                !!latestRecommendation.sketchImagePath ||
                !!latestRecommendation.sketchImageUrl?.startsWith('file://');

              return {
                ...item,
                input: response.data.input,
                recommendation: liveHasLocalSketch
                  ? latestRecommendation
                  : {
                      ...latestRecommendation,
                      sketchStatus: item.recommendation.sketchStatus,
                      sketchImageUrl: item.recommendation.sketchImageUrl,
                      sketchImagePath: item.recommendation.sketchImagePath,
                      sketchErrorMessage: item.recommendation.sketchErrorMessage,
                    },
              };
            } catch {
              return item;
            }
          })
        );

        if (isMounted) {
          setItems(refreshedItems);
        }

        // Persist refresh even if the user has navigated away
        await replaceWeekPlan(refreshedItems);
      } catch (error) {
        if (isMounted) {
          setIsLoadingWeek(false);
          hasLoadedOnceRef.current = true;
        }
        void logAuthEvent(`week-load ERROR — ${error instanceof Error ? error.message : String(error)}`, null);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, []);

  useFocusEffect(hydrate);

  return {
    items, setItems, savedOutfitIds, setSavedOutfitIds, forecastByDay, isLoadingWeek,
    closetItems, setClosetItems, closetSavedOutfitIds, setClosetSavedOutfitIds,
  };
}
