import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import type { OutfitThumbnailItem } from '@/components/cards/OutfitItemThumbnailRow';
import { useWardrobes } from '@/hooks/use-wardrobes';
import { recordError } from '@/lib/crashlytics';
import { tripDayVariantFlow } from '@/lib/trip-day-variant-flow';
import { closetService } from '@/services/closet';
import { tripOutfitsService } from '@/services/trip-outfits';
import type { TripOutfitDay } from '@/services/trip-outfits';
import type { ClosetItem } from '@/types/closet';

export function useTripDayVariants() {
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [variants, setVariants] = useState<TripOutfitDay[]>([]);
  const [closetItems, setClosetItems] = useState<ClosetItem[]>([]);
  const [swappedItems, setSwappedItems] = useState<OutfitThumbnailItem[]>([]);
  // Wardrobe scope (wardrobe-aware generation pass) — carried on the
  // pending request from the day's own stored plan (same scope the
  // original generation used; see useTripResultsActions.ts's
  // handleGenerateVariants), captured here since consumePendingRequest()
  // is one-shot and the request object itself is gone after the effect.
  const [collectionId, setCollectionId] = useState<string | null>(null);
  const { getName } = useWardrobes();
  const wardrobeName = collectionId ? getName(collectionId) : null;

  useEffect(() => {
    closetService.getItems().then((res) => {
      if (res.success && res.data) setClosetItems(res.data.items ?? []);
    }).catch((error) => recordError(error, 'trip_day_variants_closet_items_load'));

    const request = tripDayVariantFlow.consumePendingRequest();
    if (!request) {
      setErrorMessage('No swap request found — go back and try again.');
      setIsLoading(false);
      return;
    }
    setSwappedItems(request.swappedItems);
    setCollectionId(request.collectionId ?? null);

    let cancelled = false;
    (async () => {
      try {
        const result = await tripOutfitsService.generateDayVariants(request);
        if (!cancelled) setVariants(result);
      } catch (error) {
        if (!cancelled) setErrorMessage(error instanceof Error ? error.message : 'Could not generate variants.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Awaits emit() before navigating back — the listener's persistDay write
  // is a real network call; see trip-day-swap-flow.ts's matching comment
  // for why an un-awaited write racing the return navigation is a bug.
  async function selectVariant(day: TripOutfitDay) {
    await tripDayVariantFlow.emit(day);
    router.back();
  }

  return { isLoading, errorMessage, variants, closetItems, swappedItems, wardrobeName, selectVariant };
}
