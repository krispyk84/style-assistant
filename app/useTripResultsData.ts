import { Dispatch, SetStateAction, useCallback, useEffect, useRef, useState } from 'react';

import { recordError } from '@/lib/crashlytics';
import { useFragranceVariety } from '@/hooks/use-fragrance-variety';
import { tripDraftStorage } from '@/lib/trip-draft-storage';
import type { StoredTripPlan } from '@/lib/trip-outfits-storage';
import { tripOutfitsStorage } from '@/lib/trip-outfits-storage';
import { WARDROBE_CANNOT_SUPPORT_PREFIX } from '@/lib/wardrobes/wardrobe-scope';
import { closetService } from '@/services/closet';
import { savedTripsService } from '@/services/saved-trips';
import { tripOutfitsService } from '@/services/trip-outfits';
import type { TripOutfitDay } from '@/services/trip-outfits';
import type { ClosetItem } from '@/types/closet';
import {
  buildPreviousTripDaysSummary,
  buildStoredTripPlanFromDraft,
  buildStoredTripPlanFromSavedTrip,
  buildTripDayGenerationParams,
  collectUsedAnchorItemIds,
  collectUsedFootwear,
  collectUsedOuterwear,
  computeTripGenerationResumePoint,
  dedupeTripDaysByIndex,
} from './trip-results-mappers';

type UseTripResultsDataParams = {
  tripId?: string;
  savedTripId?: string;
  isProgressive: boolean;
};

export type TripResultsData = {
  plan: StoredTripPlan | null;
  setPlan: Dispatch<SetStateAction<StoredTripPlan | null>>;
  days: TripOutfitDay[];
  setDays: Dispatch<SetStateAction<TripOutfitDay[]>>;
  isLoading: boolean;
  errorMessage: string | null;
  progressDay: number;
  totalProgressDays: number;
  closetItems: ClosetItem[];
  /**
   * The wardrobe scope for this trip — available as soon as the draft
   * loads, before `plan` exists (progressive generation's `plan` stays
   * null until the first day resolves). Lets the loader show it from the
   * very first frame rather than waiting on day 0.
   */
  draftCollectionId: string | null;
  /**
   * True when `errorMessage` is a CollectionCannotSupportError — the
   * screen's cue to offer "Try with your entire closet" instead of (or
   * alongside) its generic error text.
   */
  isInsufficientWardrobeError: boolean;
  /** Re-runs generation from the same resume point with the wardrobe scope cleared. Only meaningful when `isInsufficientWardrobeError` is true. */
  retryWithEntireCloset: () => void;
  /** Stops the progressive day loop after the in-flight day finishes. Days already generated are kept; the draft is preserved so the trip can be resumed. No-op when no generation is running. */
  stopGeneration: () => void;
};

export function useTripResultsData({
  tripId,
  savedTripId,
  isProgressive,
}: UseTripResultsDataParams): TripResultsData {
  const [plan, setPlan] = useState<StoredTripPlan | null>(null);
  const [days, setDays] = useState<TripOutfitDay[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [progressDay, setProgressDay] = useState(0);
  const fragranceVariety = useFragranceVariety();
  const [totalProgressDays, setTotalProgressDays] = useState(0);
  const [closetItems, setClosetItems] = useState<ClosetItem[]>([]);
  const [draftCollectionId, setDraftCollectionId] = useState<string | null>(null);
  const progressiveRunning = useRef(false);
  // GEN_CONSOLIDATION: user-requested stop for the progressive day loop.
  // Set by stopGeneration; the loop checks it before starting each new
  // day and breaks out, keeping the days already generated. The in-flight
  // day (if any) finishes — an already-submitted styling call cannot be
  // un-submitted — but no further day is started and no further paid call
  // is made. The draft is preserved on stop so the trip can be resumed.
  const stopRequestedRef = useRef(false);

  const stopGeneration = useCallback(() => {
    stopRequestedRef.current = true;
  }, []);

  const isInsufficientWardrobeError = !!errorMessage?.startsWith(WARDROBE_CANNOT_SUPPORT_PREFIX);

  useEffect(() => {
    closetService.getItems().then((res) => {
      if (res.success && res.data) setClosetItems(res.data.items ?? []);
    }).catch((error) => recordError(error, 'trip_results_closet_items_load'));
  }, []);

  // Wrapped in an outer try/catch/finally so ANY throw here — including from
  // tripOutfitsStorage.save/appendDay below, not just the per-day generation
  // call — logs, surfaces a message, and clears isLoading/progressiveRunning.
  // Before this fix, a throw from those storage calls left the caller
  // (`void runProgressiveGeneration(tripId)`, uncaught) on an infinite
  // spinner with progressiveRunning stuck true forever.
  const runProgressiveGeneration = useCallback(async (activeTripId: string) => {
    if (progressiveRunning.current) return;
    progressiveRunning.current = true;
    stopRequestedRef.current = false;

    try {
      const draft = await tripDraftStorage.load().catch(() => null);
      if (!draft) {
        setErrorMessage('Trip details not found. Please go back and try again.');
        setIsLoading(false);
        return;
      }
      setDraftCollectionId(draft.collectionId ?? null);

      // Resume rather than restart from day 0 if a previous run for this
      // exact tripId already generated some days. The realistic trigger is a
      // cold app relaunch mid-generation (backgrounded, OS reclaims memory,
      // Expo Router restores this same route from its persisted nav state) —
      // a fresh process, one instance, no live race, just resuming from what
      // was already persisted instead of silently re-running (and re-billing)
      // completed days. Investigated 2026-09-07 (Maintenance Checkpoint 5)
      // whether a live cross-invocation race (two instances for the same
      // tripId genuinely running at once) is reachable via normal navigation:
      // it isn't — createTripId() stamps a fresh id from Date.now() on every
      // "Build"/"Continue" tap, and the only screen that can reopen an
      // EXISTING tripId (TravelPlannerScreen's saved-trips list) does so via
      // savedTripId, a different code path entirely that never sets
      // isProgressiveGeneration. No cross-invocation lock added — there's
      // nothing currently reachable for it to guard against; revisit if a
      // future entry point ever lets a user navigate back into an
      // already-generating (not-yet-saved) trip by its original tripId.
      const existingPlan = await tripOutfitsStorage.load(activeTripId).catch(() => null);
      // Normalise the seed: a previous run could have persisted the same
      // dayIndex twice (the old days[0] bug) or left a gap.
      const generatedDays: TripOutfitDay[] = existingPlan?.days
        ? dedupeTripDaysByIndex(existingPlan.days)
        : [];
      const { totalDays, startIndex, isAlreadyComplete } = computeTripGenerationResumePoint({
        numDays: draft.numDays,
        existingDays: existingPlan?.days,
      });

      if (isAlreadyComplete && existingPlan) {
        setTotalProgressDays(0);
        setPlan(existingPlan);
        setDays(generatedDays);
        setIsLoading(false);
        void tripDraftStorage.clear();
        return;
      }

      setTotalProgressDays(totalDays);
      setProgressDay(startIndex);

      const planMeta = existingPlan ?? buildStoredTripPlanFromDraft(activeTripId, draft);
      if (!existingPlan) await tripOutfitsStorage.save(planMeta);

      if (generatedDays.length > 0) {
        setDays([...generatedDays]);
        setPlan({ ...planMeta, days: generatedDays });
        setIsLoading(false);
      }

      for (let index = startIndex; index < totalDays; index++) {
        // GEN_CONSOLIDATION: stop after the in-flight day finishes. Break
        // before starting a new day so no further paid call is made.
        if (stopRequestedRef.current) break;
        // A gap-filling resume can already hold later days (e.g. day 2
        // exists while day 1 is missing) — never re-generate (and re-bill)
        // a day that already exists.
        if (generatedDays.some((d) => d.dayIndex === index)) continue;
        setProgressDay(index);

        const params = buildTripDayGenerationParams({
          tripId: activeTripId,
          draft,
          dayIndex: index,
          previousDaysSummary: buildPreviousTripDaysSummary(generatedDays),
          usedOuterwear: collectUsedOuterwear(generatedDays),
          usedFootwear: collectUsedFootwear(generatedDays),
          usedAnchorItemIds: collectUsedAnchorItemIds(generatedDays),
          fragranceVariety,
        });

        // The service can return all days it computed (or a stale day), not
        // just the requested one — never trust result.days[0]. Find the day
        // actually generated for this index; retry once on a mismatch, then
        // leave the gap and move on rather than losing the whole trip. The
        // resume point (max contiguous dayIndex) re-attempts a skipped day
        // on the next run.
        let newDay: TripOutfitDay | undefined;
        for (let attempt = 0; attempt < 2 && !newDay; attempt++) {
          if (stopRequestedRef.current) break;
          let result;
          try {
            result = await tripOutfitsService.generateTripOutfits(params);
          } catch (err) {
            recordError(err, 'trip_progressive_generation_day_failed');
            setErrorMessage(err instanceof Error ? err.message : 'Generation failed. Please go back and try again.');
            setIsLoading(false);
            return;
          }
          newDay = (result.days ?? []).find((d) => d.dayIndex === index);
        }
        if (!newDay) {
          recordError(
            new Error(`Trip generation returned no day for dayIndex ${index}`),
            'trip_progressive_generation_day_mismatch',
          );
          continue;
        }

        // Replace any existing entry for this dayIndex (or id) instead of
        // appending — a re-generated day must never produce a duplicate card.
        const existingAtIndex = generatedDays.findIndex(
          (d) => d.dayIndex === index || d.id === newDay.id,
        );
        if (existingAtIndex >= 0) {
          generatedDays[existingAtIndex] = newDay;
        } else {
          generatedDays.push(newDay);
        }
        generatedDays.sort((a, b) => a.dayIndex - b.dayIndex);
        setDays([...generatedDays]);

        if (index === 0) {
          setPlan({ ...planMeta, days: generatedDays });
          setIsLoading(false);
        }

        await tripOutfitsStorage.appendDay(activeTripId, newDay);
      }

      setPlan((prev) => prev ? { ...prev, days: generatedDays } : null);
      setTotalProgressDays(0);
      if (stopRequestedRef.current) {
        // Stopped early: leave the loading gate (the user is taken back to
        // the partial plan) and keep the draft so the trip can be resumed
        // from the next ungenerated day.
        setIsLoading(false);
      } else {
        void tripDraftStorage.clear();
      }
    } catch (err) {
      recordError(err, 'trip_progressive_generation_failed');
      setErrorMessage(err instanceof Error ? err.message : 'Something went wrong generating your trip. Please go back and try again.');
      setIsLoading(false);
    } finally {
      progressiveRunning.current = false;
    }
  }, []);

  /**
   * "Try with your entire closet" — the recovery action on a
   * CollectionCannotSupportError. Clears the wardrobe scope on both the
   * draft (read fresh by each day's generation params) and any
   * already-persisted plan meta (so the "From <wardrobe>" provenance
   * reflects the widened scope too), then re-runs generation from the
   * same resume point — already-generated days are kept, never re-billed.
   */
  const retryWithEntireCloset = useCallback(() => {
    if (!tripId) return;
    void (async () => {
      const draft = await tripDraftStorage.load().catch(() => null);
      if (draft) await tripDraftStorage.save({ ...draft, collectionId: null }).catch(() => {});
      const existingPlan = await tripOutfitsStorage.load(tripId).catch(() => null);
      if (existingPlan) await tripOutfitsStorage.save({ ...existingPlan, collectionId: null }).catch(() => {});
      setDraftCollectionId(null);
      setErrorMessage(null);
      setIsLoading(true);
      progressiveRunning.current = false;
      void runProgressiveGeneration(tripId);
    })();
  }, [tripId, runProgressiveGeneration]);

  useEffect(() => {
    if (!tripId && !savedTripId) {
      setErrorMessage('Missing trip ID.');
      setIsLoading(false);
      return;
    }

    if (savedTripId) {
      savedTripsService.getById(savedTripId).then((detail) => {
        const savedPlan = buildStoredTripPlanFromSavedTrip(detail);
        setPlan(savedPlan);
        setDays(detail.days);
        setIsLoading(false);
      }).catch(() => {
        setErrorMessage('Could not load saved trip. Please try again.');
        setIsLoading(false);
      });
      return;
    }

    if (isProgressive && tripId) {
      void runProgressiveGeneration(tripId);
      return;
    }

    if (!tripId) return;
    tripOutfitsStorage.load(tripId).then((loaded) => {
      if (!loaded) {
        setErrorMessage('Trip plan not found. Please go back and try again.');
      } else {
        setPlan(loaded);
        setDays(loaded.days);
      }
      setIsLoading(false);
    }).catch(() => {
      setErrorMessage('Could not load trip. Please go back and try again.');
      setIsLoading(false);
    });
  }, [isProgressive, runProgressiveGeneration, savedTripId, tripId]);

  return {
    plan,
    setPlan,
    draftCollectionId,
    isInsufficientWardrobeError,
    retryWithEntireCloset,
    days,
    setDays,
    isLoading,
    errorMessage,
    progressDay,
    totalProgressDays,
    closetItems,
    stopGeneration,
  };
}
