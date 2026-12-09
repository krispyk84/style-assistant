import { useRef, useState } from 'react';

import { appConfig } from '@/constants/config';
import { useUndoableRemove } from '@/hooks/use-undoable-remove';
import { deleteSavedClosetOutfit, loadSavedClosetOutfits, type SavedClosetOutfit } from '@/lib/closet-outfit-storage';
import {
  deleteSavedOutfit,
  loadSavedOutfits,
  replaceSavedOutfits,
} from '@/lib/saved-outfits-storage';
import { outfitsService } from '@/services/outfits';
import type { SavedOutfit } from '@/types/style';

// ── Hook ───────────────────────────────────────────────────────────────────────

export function useFavouritesData() {
  const [favourites, setFavourites] = useState<SavedOutfit[]>([]);
  const [favouritesLoading, setFavouritesLoading] = useState(true);
  const [favouritesError, setFavouritesError] = useState<string | null>(null);
  const [closetFavourites, setClosetFavourites] = useState<SavedClosetOutfit[]>([]);
  // Only the genuinely first load shows the full loading state — a refocus
  // with data already on screen refreshes silently in the background so
  // switching back into this tab never flickers back to a loading state.
  const hasLoadedOnceRef = useRef(false);

  const { performRemove } = useUndoableRemove();

  function load() {
    let isMounted = true;
    if (!hasLoadedOnceRef.current) setFavouritesLoading(true);

    void loadSavedClosetOutfits().then((saved) => {
      if (isMounted) setClosetFavourites(saved);
    });

    void (async () => {
      try {
        const saved = await loadSavedOutfits();

        if (!isMounted) return;
        setFavourites(saved);
        setFavouritesError(null);
        setFavouritesLoading(false);
        hasLoadedOnceRef.current = true;

        // Hydrate any outfits whose sketch was still pending at save time,
        // plus (R4-D) any ready outfit whose stored sketchImageUrl is still
        // the backend tier-sketch route: a row saved before the fix had its
        // local file:// pointer discarded at save time, but the local
        // outfits table still holds sketchImagePath, so the live result can
        // restore it. Self-terminating: once healed the URL is file:// and
        // the outfit no longer qualifies. Only adopt when the live result
        // actually has a local sketch; otherwise leave the row untouched.
        const hydrated = await Promise.all(
          saved.map(async (savedOutfit) => {
            const stored = savedOutfit.recommendation;
            const storedSketchIsBackendUrl =
              !!appConfig.apiBaseUrl &&
              !!stored.sketchImageUrl &&
              stored.sketchImageUrl.startsWith(appConfig.apiBaseUrl);
            const needsHydration =
              stored.sketchStatus === 'pending' ||
              (stored.sketchStatus === 'ready' && storedSketchIsBackendUrl);
            if (!needsHydration) return savedOutfit;
            const res = await outfitsService.getOutfitResult(savedOutfit.requestId);
            if (!res.success || !res.data) return savedOutfit;
            const live = res.data.recommendations.find((r) => r.tier === stored.tier);
            if (!live || live.sketchStatus !== 'ready') return savedOutfit;
            const liveHasLocalSketch =
              !!live.sketchImagePath || !!live.sketchImageUrl?.startsWith('file://');
            if (stored.sketchStatus === 'ready' && !liveHasLocalSketch) return savedOutfit;
            return {
              ...savedOutfit,
              recommendation: {
                ...stored,
                sketchStatus: live.sketchStatus,
                sketchImageUrl: live.sketchImageUrl,
                sketchImagePath: live.sketchImagePath ?? stored.sketchImagePath,
              },
            };
          })
        );

        if (!isMounted) return;
        setFavourites(hydrated);
        await replaceSavedOutfits(hydrated);
      } catch {
        if (!isMounted) return;
        setFavourites([]);
        setFavouritesError('Failed to load saved outfits.');
        setFavouritesLoading(false);
        hasLoadedOnceRef.current = true;
      }
    })();

    return () => { isMounted = false; };
  }

  function handleDelete(savedOutfitId: string) {
    const removed = favourites.find((f) => f.id === savedOutfitId);
    if (!removed) return;
    setFavourites((prev) => prev.filter((f) => f.id !== savedOutfitId));
    performRemove({
      message: 'Saved outfit removed.',
      optimisticRemove: () => {},
      commitDelete: () => deleteSavedOutfit(savedOutfitId),
      restore: () => setFavourites((prev) => [removed, ...prev]),
    });
  }

  function handleDeleteClosetFavourite(id: string) {
    const removed = closetFavourites.find((f) => f.id === id);
    if (!removed) return;
    setClosetFavourites((prev) => prev.filter((f) => f.id !== id));
    performRemove({
      message: 'Saved outfit removed.',
      optimisticRemove: () => {},
      commitDelete: () => deleteSavedClosetOutfit(id),
      restore: () => setClosetFavourites((prev) => [removed, ...prev]),
    });
  }

  return {
    favourites,
    favouritesLoading,
    favouritesError,
    closetFavourites,
    load,
    handleDelete,
    handleDeleteClosetFavourite,
  };
}
