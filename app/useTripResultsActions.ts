import { router } from 'expo-router';
import { Dispatch, SetStateAction, useCallback, useEffect, useRef, useState } from 'react';

import type { OutfitThumbnailItem } from '@/components/cards/OutfitItemThumbnailRow';
import type { SwapOutfitWorkflow } from '@/components/cards/SwapOutfitChooserSheet';
import { recordError } from '@/lib/crashlytics';
import { buildTripDayVariantsHref } from '@/lib/trip-route';
import { tripDayVariantFlow } from '@/lib/trip-day-variant-flow';
import { tripDaySwapFlow } from '@/lib/trip-day-swap-flow';
import { mapLookRecommendationToTripDay } from '@/lib/trip-day-swap-mappers';
import type { StoredTripPlan } from '@/lib/trip-outfits-storage';
import { tripOutfitsStorage } from '@/lib/trip-outfits-storage';
import { savedTripsService } from '@/services/saved-trips';
import { tripOutfitsService } from '@/services/trip-outfits';
import type { TripOutfitDay } from '@/services/trip-outfits';
import { buildSaveTripPayload } from './trip-results-mappers';

type UseTripResultsActionsParams = {
  plan: StoredTripPlan | null;
  days: TripOutfitDay[];
  setDays: Dispatch<SetStateAction<TripOutfitDay[]>>;
  tripId?: string;
  savedTripId?: string;
  startSketchPoll: (dayId: string, jobId: string, tripId: string) => void;
  stopSketchPoll: (dayId: string) => void;
};

// Shared with useTripSketchPolling, which calls the latest persistDay via a
// ref the screen keeps current — see TripResultsScreen.tsx.
export type PersistDayFn = (tripId: string, updatedDay: TripOutfitDay) => Promise<void>;

export function useTripResultsActions({
  plan,
  days,
  setDays,
  tripId,
  savedTripId,
  startSketchPoll,
  stopSketchPoll,
}: UseTripResultsActionsParams) {
  const [regeneratingDays, setRegeneratingDays] = useState<Set<string>>(new Set());
  const [isSaving, setIsSaving] = useState(false);
  const [savedDbId, setSavedDbId] = useState<string | null>(savedTripId ?? null);
  const [updatingAccessoryDayId, setUpdatingAccessoryDayId] = useState<string | null>(null);

  // Days whose sketch was just cleared by "Remove from Outfit" — that flow
  // deliberately waits for the user to explicitly tap Generate Sketch for
  // the new composition rather than auto-redrawing behind them, so these
  // ids are excluded from the auto-generate effect below until the user
  // does exactly that (which also clears them from this set).
  const awaitingManualSketchRef = useRef<Set<string>>(new Set());

  // Latest rendered days, for persistDay below: the full days array it
  // posts must come from the freshest state, not the `days` value closed
  // over when the callback was created — two quick edits (or an edit + a
  // sketch-poll update) could otherwise re-post a stale sibling list and
  // silently wipe the first edit server-side. The ref is synced in an
  // effect, so inside the same tick as a setDays call it still holds the
  // last-confirmed days — exactly what nextDays/previousDay need.
  const daysRef = useRef(days);
  useEffect(() => {
    daysRef.current = days;
  }, [days]);

  // Persists a single day's edit past this screen session. An unsaved trip
  // lives only in local AsyncStorage (tripOutfitsStorage); an already-saved
  // trip has to be re-posted to the backend (upserts on tripId) — without
  // this, every mutation below (love/hate, sketch, variant swap, hat/bag
  // toggle, remove-from-outfit) only ever updated in-memory `days` and
  // reverted to the last-saved version on the next visit.
  //
  // Branches on savedDbId, NOT the savedTripId route param — savedTripId is
  // frozen for the life of this screen (useLocalSearchParams), so a trip
  // that becomes saved mid-session (via handleSaveTrip below, which sets
  // savedDbId) would otherwise keep routing every later mutation to local
  // storage even though the trip now genuinely exists in the backend.
  // savedDbId is initialized from savedTripId and only ever updated to an
  // equally-valid fresher id, so this is a strict improvement, not a
  // behavior change for the already-saved-on-load case.
  //
  // savedTripsService.save already converts a resolved {success:false} API
  // response into a thrown Error (services/saved-trips/api-saved-trips-service.ts),
  // so the only two outcomes this needs to distinguish are "resolved" and
  // "rejected" — both handled by the same catch below. `daysRef.current`
  // is the last-confirmed days at the moment each caller invokes this —
  // every call site does setDays(...) then synchronously `await
  // persistDay(...)` in the same tick, before React re-renders and the
  // effect syncs the ref — so `previousDay` reliably holds the
  // last-confirmed value to revert to on failure, with no new state needed
  // to track it separately.
  const persistDay = useCallback(async (activeTripId: string, updatedDay: TripOutfitDay) => {
    if (savedDbId && plan) {
      const latestDays = daysRef.current;
      // Match by id first; fall back to dayIndex so an edit is never
      // silently dropped when the id changed. If neither matches, append —
      // the edit is real, losing it is worse than an extra entry.
      const hasIdMatch = latestDays.some((d) => d.id === updatedDay.id);
      const matches = (d: TripOutfitDay) =>
        hasIdMatch ? d.id === updatedDay.id : d.dayIndex === updatedDay.dayIndex;
      const previousDay = latestDays.find(matches);
      const nextDays = latestDays.some(matches)
        ? latestDays.map((d) => (matches(d) ? updatedDay : d))
        : [...latestDays, updatedDay];
      try {
        await savedTripsService.save(buildSaveTripPayload(plan, nextDays));
      } catch (error) {
        recordError(error, 'saved_trip_day_persist_failed');
        // The optimistic update already showed updatedDay before this ran —
        // the server never actually got it, so revert rather than leave a
        // phantom "saved" state that silently disappears on next load.
        if (previousDay) {
          setDays((prev) => prev.map((d) => (matches(d) ? previousDay : d)));
        }
      }
    } else {
      await tripOutfitsStorage.updateDay(activeTripId, updatedDay);
    }
  }, [plan, savedDbId, setDays]);

  const handleGenerateSketch = useCallback(async (day: TripOutfitDay) => {
    const activeTripId = plan?.tripId ?? tripId;
    if (!activeTripId || !plan) return;

    awaitingManualSketchRef.current.delete(day.id);
    const updatedLoading: TripOutfitDay = { ...day, sketchStatus: 'loading' };
    setDays((prev) => prev.map((current) => (current.id === day.id ? updatedLoading : current)));

    try {
      const { jobId } = await tripOutfitsService.startDaySketch({
        destination: plan.destination,
        dayTitle: day.title,
        climateLabel: plan.climateLabel,
        pieces: day.pieces,
        shoes: day.shoes,
        accessories: day.accessories,
        bag: day.bag,
      });

      const withJob: TripOutfitDay = { ...updatedLoading, sketchJobId: jobId };
      setDays((prev) => prev.map((current) => (current.id === day.id ? withJob : current)));
      await persistDay(activeTripId, withJob);

      startSketchPoll(day.id, jobId, activeTripId);
    } catch {
      const failed: TripOutfitDay = { ...day, sketchStatus: 'failed' };
      setDays((prev) => prev.map((current) => (current.id === day.id ? failed : current)));
      await persistDay(activeTripId, failed);
    }
  }, [persistDay, plan, setDays, startSketchPoll, tripId]);

  const handleLove = useCallback(async (day: TripOutfitDay) => {
    const activeTripId = plan?.tripId ?? tripId;
    if (!activeTripId) return;
    const newFeedback = day.feedback === 'love' ? null : 'love' as const;
    const updated: TripOutfitDay = { ...day, feedback: newFeedback };
    setDays((prev) => prev.map((current) => (current.id === day.id ? updated : current)));
    await persistDay(activeTripId, updated);
  }, [persistDay, plan?.tripId, setDays, tripId]);

  const handleHate = useCallback(async (day: TripOutfitDay) => {
    const activeTripId = plan?.tripId ?? tripId;
    if (!activeTripId || !plan) return;

    stopSketchPoll(day.id);
    setRegeneratingDays((prev) => new Set(prev).add(day.id));

    try {
      const newDay = await tripOutfitsService.regenerateDay({
        tripId: activeTripId,
        dayIndex: day.dayIndex,
        date: day.date,
        dayType: day.dayType,
        formalityTier: day.formalityTier,
        destination: plan.destination,
        country: plan.country,
        climateLabel: plan.climateLabel,
        avgHighC: plan.avgHighC,
        avgLowC: plan.avgLowC,
        activities: plan.activities,
        dressCode: plan.dressCode,
        styleVibe: plan.styleVibe,
        purposes: plan.purposes,
        previousPieces: day.pieces,
        previousShoes: day.shoes,
        isFullCloset: !!day.closetItemIds?.length,
        // C04: regenerate keeps the stored plan's wardrobe scope — a
        // wardrobe day never silently widens to All my closet.
        collectionId: plan.collectionId ?? null,
      });

      setDays((prev) => prev.map((current) => (current.id === day.id ? newDay : current)));
      await persistDay(activeTripId, newDay);
    } catch {
      // Regeneration failed: leave the card as-is.
    } finally {
      setRegeneratingDays((prev) => {
        const next = new Set(prev);
        next.delete(day.id);
        return next;
      });
    }
  }, [persistDay, plan, setDays, stopSketchPoll, tripId]);

  // Project Rotation Package 7A: resolving a surfaced pinnedAnchorConflict
  // via the "Use anyway" action — regenerates just this one day, forcing
  // the pinned anchor back in despite reading as unavailable. Mirrors
  // handleHate's regenerate shape exactly; only the two anchor fields
  // differ. The override is a one-off argument on this single call, never
  // persisted — a later conflict on this same anchor surfaces again.
  const resolveAnchorConflictByOverride = useCallback(async (day: TripOutfitDay) => {
    const activeTripId = plan?.tripId ?? tripId;
    if (!activeTripId || !plan || !day.pinnedAnchorConflict) return;

    stopSketchPoll(day.id);
    setRegeneratingDays((prev) => new Set(prev).add(day.id));

    try {
      const newDay = await tripOutfitsService.regenerateDay({
        tripId: activeTripId,
        dayIndex: day.dayIndex,
        date: day.date,
        dayType: day.dayType,
        formalityTier: day.formalityTier,
        destination: plan.destination,
        country: plan.country,
        climateLabel: plan.climateLabel,
        avgHighC: plan.avgHighC,
        avgLowC: plan.avgLowC,
        activities: plan.activities,
        dressCode: plan.dressCode,
        styleVibe: plan.styleVibe,
        purposes: plan.purposes,
        previousPieces: day.pieces,
        previousShoes: day.shoes,
        isFullCloset: !!day.closetItemIds?.length,
        collectionId: plan.collectionId ?? null,
        anchorItemId: day.pinnedAnchorConflict.closetItemId,
        anchorAvailabilityOverride: true,
      });

      setDays((prev) => prev.map((current) => (current.id === day.id ? newDay : current)));
      await persistDay(activeTripId, newDay);
    } catch {
      // Resolution failed: leave the card (and its conflict notice) as-is.
    } finally {
      setRegeneratingDays((prev) => {
        const next = new Set(prev);
        next.delete(day.id);
        return next;
      });
    }
  }, [persistDay, plan, setDays, stopSketchPoll, tripId]);

  // Swap 1-2 items on a fullCloset day: push a request for the dedicated
  // variant-selection screen, then wait for it to hand back the chosen day.
  const handleGenerateVariants = useCallback((day: TripOutfitDay, swapItemIds: string[], swappedItems: OutfitThumbnailItem[]) => {
    const activeTripId = plan?.tripId ?? tripId;
    if (!activeTripId || !plan) return;

    const keepItemIds = (day.closetItemIds ?? []).filter((id) => !swapItemIds.includes(id));

    tripDayVariantFlow.setPendingRequest({
      tripId: activeTripId,
      dayIndex: day.dayIndex,
      date: day.date,
      dayType: day.dayType,
      formalityTier: day.formalityTier,
      destination: plan.destination,
      country: plan.country,
      climateLabel: plan.climateLabel,
      avgHighC: plan.avgHighC,
      avgLowC: plan.avgLowC,
      activities: plan.activities,
      dressCode: plan.dressCode,
      styleVibe: plan.styleVibe,
      purposes: plan.purposes,
      keepItemIds,
      swapItemIds,
      swappedItems,
      // C04: variants keep the stored plan's wardrobe scope.
      collectionId: plan.collectionId ?? null,
    });

    tripDayVariantFlow.setListener(async (selectedDay) => {
      stopSketchPoll(day.id);
      const merged: TripOutfitDay = { ...selectedDay, id: day.id, feedback: null };
      setDays((prev) => prev.map((current) => (current.id === day.id ? merged : current)));
      await persistDay(activeTripId, merged);
    });

    router.push(buildTripDayVariantsHref());
  }, [persistDay, plan, setDays, stopSketchPoll, tripId]);

  // Clear any dangling listener if the screen unmounts before a selection is made.
  useEffect(() => () => tripDayVariantFlow.clearListener(), []);

  // Replaces this day's entire outfit via Build Around a Piece or Ask a
  // Stylist: launches the real standalone screen (route params carry the
  // day's formality/closet-only default/context — the same mechanism
  // create-look.tsx already uses for its closetItemId/closetOnly pre-fill,
  // not a new pending-request slot, since these are simple strings) and
  // waits for tripDaySwapFlow to hand back whichever look the user picked.
  const handleSwapOutfit = useCallback((day: TripOutfitDay, workflow: SwapOutfitWorkflow) => {
    const activeTripId = plan?.tripId ?? tripId;
    if (!activeTripId || !plan) return;

    tripDaySwapFlow.setListener(async (recommendation, tier) => {
      stopSketchPoll(day.id);
      const merged = mapLookRecommendationToTripDay(day, recommendation, tier);
      setDays((prev) => prev.map((current) => (current.id === day.id ? merged : current)));
      await persistDay(activeTripId, merged);
    });

    const swapParams = {
      swapDayTitle: day.title,
      swapTripId: activeTripId,
      // Threaded through to the return trip's router.dismissTo call
      // (MultiLookResults.tsx) so it lands back on trip-results with the SAME
      // savedTripId this screen was loaded with — without it, dismissTo's
      // params would be missing savedTripId, useTripResultsData's load effect
      // would see savedTripId change to undefined and re-run down its
      // local-AsyncStorage branch instead of the DB one, reloading a stale
      // local snapshot (this trip's real state lives only in the DB once
      // savedDbId is set — persistDay never mirrors DB writes back to local
      // storage) and making every day look like it needs a fresh sketch.
      swapSavedTripId: savedDbId ?? undefined,
      swapContextLine: `${plan.destination} — ${day.title}`,
      swapClosetOnly: day.closetItemIds?.length ? 'true' : undefined,
    };

    router.push(
      workflow === 'buildAroundPiece'
        ? { pathname: '/create-look', params: { ...swapParams, swapFormality: day.formalityTier ?? 'casual' } }
        : { pathname: '/stylist-outfit', params: swapParams },
    );
  }, [persistDay, plan, savedDbId, setDays, stopSketchPoll, tripId]);

  // Clear any dangling swap listener if the screen unmounts before a selection is made.
  useEffect(() => () => tripDaySwapFlow.clearListener(), []);

  // Toggle a hat/bag in or out of a fullCloset day: reloads just that day's
  // item list and sketch, leaving every other already-chosen item, plus the
  // title/rationale, untouched. Mirrors handleGenerateSketch's job-then-poll
  // flow for kicking off the fresh sketch once the new item list is known.
  const handleToggleDayAccessory = useCallback(async (day: TripOutfitDay, toggle: { includeHat: boolean; includeBag: boolean }) => {
    const activeTripId = plan?.tripId ?? tripId;
    if (!activeTripId || !plan || updatingAccessoryDayId) return;

    setUpdatingAccessoryDayId(day.id);
    try {
      const result = await tripOutfitsService.updateDayAccessories({
        itemIds: day.closetItemIds ?? [],
        dayType: day.dayType,
        formalityTier: day.formalityTier,
        includeHat: toggle.includeHat,
        includeBag: toggle.includeBag,
      });

      stopSketchPoll(day.id);
      const updatedDay: TripOutfitDay = {
        ...day,
        pieces: result.pieces,
        shoes: result.shoes,
        bag: result.bag,
        accessories: result.accessories,
        closetItemIds: result.closetItemIds,
        sketchStatus: 'loading',
        sketchUrl: undefined,
        sketchJobId: undefined,
      };
      setDays((prev) => prev.map((current) => (current.id === day.id ? updatedDay : current)));
      await persistDay(activeTripId, updatedDay);

      const { jobId } = await tripOutfitsService.startDaySketch({
        destination: plan.destination,
        dayTitle: updatedDay.title,
        climateLabel: plan.climateLabel,
        pieces: updatedDay.pieces,
        shoes: updatedDay.shoes,
        accessories: updatedDay.accessories,
        bag: updatedDay.bag,
      });
      const withJob: TripOutfitDay = { ...updatedDay, sketchJobId: jobId };
      setDays((prev) => prev.map((current) => (current.id === day.id ? withJob : current)));
      await persistDay(activeTripId, withJob);
      startSketchPoll(day.id, jobId, activeTripId);
    } catch {
      // Update failed: leave the card as-is.
    } finally {
      setUpdatingAccessoryDayId(null);
    }
  }, [persistDay, plan, setDays, startSketchPoll, stopSketchPoll, tripId, updatingAccessoryDayId]);

  // Drops exactly one piece from a fullCloset day, keeping the title/
  // rationale and every other item untouched — mirrors handleToggleDayAccessory's
  // recompute-only-what-changed approach, but deliberately does NOT auto-start
  // a new sketch job: the composition just changed, so the old sketch no
  // longer matches it, and the user should explicitly ask for a new one
  // rather than an automatic redraw happening behind them.
  const handleRemoveItemFromDay = useCallback(async (
    day: TripOutfitDay,
    itemId: string,
    accessoryState: { includeHat: boolean; includeBag: boolean },
  ) => {
    const activeTripId = plan?.tripId ?? tripId;
    if (!activeTripId || !plan || updatingAccessoryDayId) return;

    setUpdatingAccessoryDayId(day.id);
    try {
      const filteredItemIds = (day.closetItemIds ?? []).filter((id) => id !== itemId);
      const result = await tripOutfitsService.updateDayAccessories({
        itemIds: filteredItemIds,
        dayType: day.dayType,
        formalityTier: day.formalityTier,
        includeHat: accessoryState.includeHat,
        includeBag: accessoryState.includeBag,
      });

      stopSketchPoll(day.id);
      const updatedDay: TripOutfitDay = {
        ...day,
        pieces: result.pieces,
        shoes: result.shoes,
        bag: result.bag,
        accessories: result.accessories,
        closetItemIds: result.closetItemIds,
        framework: result.framework,
        sketchStatus: 'not_started',
        sketchUrl: undefined,
        sketchJobId: undefined,
      };
      awaitingManualSketchRef.current.add(day.id);
      setDays((prev) => prev.map((current) => (current.id === day.id ? updatedDay : current)));
      await persistDay(activeTripId, updatedDay);
    } catch {
      // Update failed: leave the card as-is.
    } finally {
      setUpdatingAccessoryDayId(null);
    }
  }, [persistDay, plan, setDays, stopSketchPoll, tripId, updatingAccessoryDayId]);

  // Mirrors tierSketchService.queueSketchesForOutfit's auto-generate
  // behavior (Generate 5 Outfits/Create a Look never require a manual tap)
  // — any day that arrives at 'not_started' with no sketch job yet gets one
  // kicked off automatically, EXCEPT a day just cleared by "Remove from
  // Outfit" (awaitingManualSketchRef), which intentionally still waits for
  // an explicit tap.
  useEffect(() => {
    for (const day of days) {
      if (
        day.sketchStatus === 'not_started' &&
        !day.sketchJobId &&
        !awaitingManualSketchRef.current.has(day.id) &&
        !regeneratingDays.has(day.id) &&
        updatingAccessoryDayId !== day.id
      ) {
        void handleGenerateSketch(day);
      }
    }
  }, [days, handleGenerateSketch, regeneratingDays, updatingAccessoryDayId]);

  const handleSaveTrip = useCallback(async () => {
    if (!plan || isSaving) return;
    setIsSaving(true);
    try {
      const saved = await savedTripsService.save(buildSaveTripPayload(plan, days));
      setSavedDbId(saved.id);
    } catch {
      // User can retry.
    } finally {
      setIsSaving(false);
    }
  }, [days, isSaving, plan]);

  return {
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
  };
}
