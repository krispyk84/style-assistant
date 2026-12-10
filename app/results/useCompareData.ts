// Fetch hook for the side-by-side Compare screen (CP06, Phase 06).
//
// Loads the two already-generated results with the same read both results
// screens use — `outfitsService.getOutfitResult(requestId)` — never
// re-generating: Compare is entered only from MultiLookResults' compare
// mode, where both looks already exist. Failures are classified (WP5) so
// the screen renders the canonical ErrorState, never raw provider text.
// Closet items + saved outfits load alongside, for the per-look Anatomy
// sections (ownership captions) and Save state.

import { useCallback, useEffect, useState } from 'react';

import { classifyGenerationError, type GenerationFailure } from '@/lib/generation-errors';
import { loadSavedOutfits } from '@/lib/saved-outfits-storage';
import { closetService } from '@/services/closet';
import { outfitsService } from '@/services/outfits';
import type { GenerateOutfitsResponse } from '@/types/api';
import type { ClosetItem } from '@/types/closet';

export type CompareLookData = {
  requestId: string;
  response: GenerateOutfitsResponse;
};

export function useCompareData(requestIdA: string, requestIdB: string) {
  const [looks, setLooks] = useState<CompareLookData[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorFailure, setErrorFailure] = useState<GenerationFailure | null>(null);
  const [closetItems, setClosetItems] = useState<ClosetItem[]>([]);
  const [savedOutfitIds, setSavedOutfitIds] = useState<string[]>([]);
  const [reloadToken, setReloadToken] = useState(0);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  useEffect(() => {
    if (!requestIdA || !requestIdB) {
      setLooks(null);
      setIsLoading(false);
      return;
    }
    let isMounted = true;
    (async () => {
      setIsLoading(true);
      setErrorFailure(null);
      const [first, second, closet, saved] = await Promise.all([
        outfitsService.getOutfitResult(requestIdA),
        outfitsService.getOutfitResult(requestIdB),
        closetService.getItems(),
        loadSavedOutfits(),
      ]);
      if (!isMounted) return;
      if (!first.success || !first.data || !second.success || !second.data) {
        const failed = !first.success || !first.data ? first : second;
        setErrorFailure(classifyGenerationError(failed.error));
        setLooks(null);
      } else {
        setLooks([
          { requestId: requestIdA, response: first.data },
          { requestId: requestIdB, response: second.data },
        ]);
      }
      if (closet.success && closet.data) setClosetItems(closet.data.items);
      setSavedOutfitIds(saved.map((item) => item.id));
      setIsLoading(false);
    })();
    return () => {
      isMounted = false;
    };
  }, [requestIdA, requestIdB, reloadToken]);

  return { looks, isLoading, errorFailure, closetItems, savedOutfitIds, setSavedOutfitIds, reload };
}
