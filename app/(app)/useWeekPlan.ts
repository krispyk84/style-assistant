import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { logAuthEvent } from '@/lib/auth-event-log';
import { loadClosetWeekPlan, loadSavedClosetOutfits, type ClosetWeekPlanItem } from '@/lib/closet-outfit-storage';
import { loadWeekPlan, replaceWeekPlan } from '@/lib/week-plan-storage';
import { loadSavedOutfits } from '@/lib/saved-outfits-storage';
import { withTimeout } from '@/lib/with-timeout';
import { outfitsService } from '@/services/outfits';
import { loadNextSevenDayForecast, type WeekForecastDay } from '@/services/weather/current-weather-service';
import { getLocalDayKey } from '@/lib/week-days';
import { db } from '@/lib/db/client';
import { findWeekPlanAvailabilityConflicts, buildConflictCheckPlan, type WeekPlanAvailabilityConflict } from '@/lib/availability/week-plan-conflicts';
import { hasLoggedWearForDate, isDayDeclined } from '@/lib/wear-tracking/week-wear-confirmation';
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
  // Project Rotation Package 5, Workstream F — a non-destructive notice
  // list, never used to auto-remove/auto-swap a planned day. Computed
  // AFTER items/closetItems are set, as its own best-effort background
  // step (same "never block the screen" discipline as the per-item sketch
  // refresh above) — a failure here never prevents the week from loading.
  const [availabilityConflicts, setAvailabilityConflicts] = useState<WeekPlanAvailabilityConflict[]>([]);
  // Project Rotation Package 5, Workstream A — which planned days (by their
  // own dayKey, which doubles as the wear-tracking wornDate) already have a
  // logged wear event. Drives the "awaiting confirmation" vs. "confirmed"
  // trailing-region state per row. Refreshable on demand (after a
  // confirm/undo) via refreshConfirmedDates, without needing a full
  // useFocusEffect re-hydrate.
  const [confirmedDayKeys, setConfirmedDayKeys] = useState<Set<string>>(new Set());
  // Daily Cycle package — the decline-side mirror of confirmedDayKeys
  // ("No, I didn't wear this"). A day is never in both sets at once
  // (confirmPlannedDay clears any decline, declinePlannedDay clears any
  // wear event — see week-wear-confirmation.ts).
  const [declinedDayKeys, setDeclinedDayKeys] = useState<Set<string>>(new Set());

  // Project Rotation Package 6, Workstream D — each day's CURRENT plan
  // requestId travels alongside its dayKey, so hasLoggedWearForDate can
  // tell a stale confirmation (left behind by a since-replaced outfit)
  // apart from a genuine re-confirmation of the day's actual plan. Daily
  // Cycle package: the same pass also resolves each day's decline state,
  // one query per day either way, so this stays a single combined refresh
  // rather than two separate passes over the same day list.
  const refreshConfirmedDates = useCallback(async (days: { dayKey: string; requestId: string }[]) => {
    const todayKey = getLocalDayKey(new Date());
    const pastOrToday = days.filter((day) => day.dayKey <= todayKey);
    const results = await Promise.all(
      pastOrToday.map(async (day) => {
        const [confirmed, declined] = await Promise.all([
          hasLoggedWearForDate(day.dayKey, day.requestId, db),
          isDayDeclined(day.dayKey, day.requestId, db),
        ]);
        return { dayKey: day.dayKey, confirmed, declined };
      }),
    );
    setConfirmedDayKeys(new Set(results.filter((r) => r.confirmed).map((r) => r.dayKey)));
    setDeclinedDayKeys(new Set(results.filter((r) => r.declined).map((r) => r.dayKey)));
  }, []);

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

        // Never awaited by the main load path — a slow/failed conflict
        // check must never delay or break the week's own render.
        void (async () => {
          try {
            const plan = buildConflictCheckPlan(nextItems, nextClosetItems);
            const conflicts = plan.length > 0 ? await findWeekPlanAvailabilityConflicts(plan, getLocalDayKey(new Date()), db) : [];
            if (isMounted) setAvailabilityConflicts(conflicts);
          } catch {
            // Best-effort, read-only — leave whatever conflict list (if any) was already on screen.
          }
        })();

        void refreshConfirmedDates([
          ...nextItems.map((i) => ({ dayKey: i.dayKey, requestId: i.requestId })),
          // Closet-only days have no separate requestId field — their
          // week_plan_items row is written with requestId: outfit.id
          // (see assignClosetOutfitToWeekDay), so outfit.id IS the same
          // stable "which outfit" identity for this comparison.
          ...nextClosetItems.map((i) => ({ dayKey: i.dayKey, requestId: i.outfit.id })),
        ]).catch(() => {});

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
    availabilityConflicts,
    confirmedDayKeys, declinedDayKeys, refreshConfirmedDates,
  };
}
