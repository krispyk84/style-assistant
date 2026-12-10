import { useEffect, useMemo, useState } from 'react';

import { useAppSession } from '@/hooks/use-app-session';
import { useWardrobes } from '@/hooks/use-wardrobes';
import { db } from '@/lib/db/client';
import type { TripDraft } from '@/lib/trip-draft-storage';
import { tripDraftStorage } from '@/lib/trip-draft-storage';
import type { TripAnchorContext } from '@/lib/trip-anchor-recommender';
import { recommendTripAnchors } from '@/lib/trip-anchor-recommender';
import { scopeClosetItemsToWardrobe } from '@/lib/wardrobes/wardrobe-scope';
import { closetService } from '@/services/closet';
import type { ClosetItem } from '@/types/closet';

export function useTripAnchorData() {
  const { profile } = useAppSession();
  const [draft, setDraft] = useState<TripDraft | null>(null);
  const [draftError, setDraftError] = useState(false);
  const [allClosetItems, setAllClosetItems] = useState<ClosetItem[]>([]);
  const [closetLoaded, setClosetLoaded] = useState(false);

  useEffect(() => {
    tripDraftStorage.load().then((loadedDraft) => {
      if (loadedDraft) setDraft(loadedDraft);
      else setDraftError(true);
    }).catch(() => setDraftError(true));
  }, []);

  useEffect(() => {
    closetService
      .getItems()
      .then((res) => {
        if (res.success && res.data) setAllClosetItems(res.data.items ?? []);
      })
      .catch(() => {})
      .finally(() => setClosetLoaded(true));
  }, []);

  // Wardrobe scope (wardrobe-aware generation pass): the draft's
  // collectionId narrows the Guided/Auto/Manual anchor candidate pool to
  // that wardrobe, same as the "From My Closet" full-trip generation
  // already does server-side — reuses scopeClosetItemsToWardrobe, not a
  // second filtering implementation. "Show all closet items" is a
  // visible escape hatch, same pattern as Style a piece/Ask a Stylist.
  const collectionId = draft?.collectionId ?? null;
  const [showAllCloset, setShowAllCloset] = useState(false);
  const [scopedClosetItems, setScopedClosetItems] = useState<ClosetItem[]>([]);
  const { getName } = useWardrobes();
  const wardrobeName = collectionId ? getName(collectionId) : null;

  useEffect(() => {
    setShowAllCloset(false);
  }, [collectionId]);

  useEffect(() => {
    if (!collectionId || showAllCloset) {
      setScopedClosetItems(allClosetItems);
      return;
    }
    let cancelled = false;
    void scopeClosetItemsToWardrobe(allClosetItems, collectionId, db).then((scope) => {
      if (!cancelled) setScopedClosetItems(scope.scopedItems);
    });
    return () => {
      cancelled = true;
    };
  }, [allClosetItems, collectionId, showAllCloset]);

  const closetItems = scopedClosetItems;

  const tripCtx = useMemo<TripAnchorContext | null>(() => {
    if (!draft) return null;
    return {
      numDays: draft.numDays,
      destination: draft.destinationLabel,
      purposes: draft.purposes,
      willSwim: draft.willSwim,
      fancyNights: draft.fancyNights,
      workoutClothes: draft.workoutClothes,
      laundryAccess: draft.laundryAccess,
      shoesCount: draft.shoesCount,
      carryOnOnly: draft.carryOnOnly,
      climateLabel: draft.climateLabel,
      styleVibe: draft.styleVibe,
      gender: profile.gender as 'man' | 'woman' | 'non-binary' | undefined,
      avgHighC: draft.avgHighC,
      avgLowC: draft.avgLowC,
    };
  }, [draft, profile.gender]);

  const recommendation = useMemo(() => (
    tripCtx ? recommendTripAnchors(tripCtx) : null
  ), [tripCtx]);

  return {
    draft,
    draftError,
    closetItems,
    closetLoaded,
    hasClosetItems: closetItems.length > 0,
    wardrobeName,
    showAllCloset,
    toggleShowAllCloset: () => setShowAllCloset((v) => !v),
    tripCtx,
    recommendation,
  };
}
