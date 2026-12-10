// Shared wardrobe (collection) state (C02, F0) — the ONE hook every
// wardrobe surface uses: Closet browsing, the creation-form "Use pieces
// from" selectors, the trip mode selector, and the wardrobe sheets
// themselves.
//
// The list is a single shared store: `WardrobeProvider` (mounted once in
// app/_layout.tsx, above the whole navigation tree) owns the loaded list
// and refreshes it after every mutation, whichever surface performed it.
// `useWardrobes()` is a context consumer — every mount reads the same
// list, so a wardrobe created in the picker sheet is visible to the
// Closet screen's selector immediately, with no per-instance staleness.
// (Before F0, each mount loaded its own list and only its own mutations
// refreshed it — the picker sheet's create never reached the Closet
// screen's instance, so the selector fell back to "All my closet" for a
// wardrobe that was in fact active. That is the defect this store fixes.)
//
// The service layer (lib/wardrobes/wardrobe-service.ts) owns the rules
// (name validation, membership invariants); this store owns only the
// loaded list + refresh-after-mutation. Production call sites pass the
// `db` singleton implicitly — the store imports it from lib/db/client,
// so callers never thread a database through the UI. Mutations throw
// the service's user-facing error to the caller (sheets render
// error.message inline); refresh failures land in `error` instead.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { db } from '@/lib/db/client';
import {
  listWardrobes,
  createWardrobe,
  renameWardrobe,
  deleteWardrobe,
  addWardrobeMembers,
  removeWardrobeMembers,
  getWardrobeMemberIds,
  getWardrobesForItem,
  type WardrobeCollection,
} from '@/lib/wardrobes/wardrobe-service';

export type { WardrobeCollection };

export type WardrobeStoreValue = {
  wardrobes: WardrobeCollection[];
  /** True only until the first load resolves — after that the list is the
   * shared, freshly-loaded truth (mutations refresh it in place). */
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  create: (name: string, description?: string | null) => Promise<WardrobeCollection>;
  rename: (id: string, name: string, description?: string | null) => Promise<WardrobeCollection>;
  remove: (id: string) => Promise<void>;
  addMembers: (collectionId: string, itemIds: string[]) => Promise<number>;
  removeMembers: (collectionId: string, itemIds: string[]) => Promise<number>;
  getMemberIds: (collectionId: string) => Promise<Set<string>>;
  getWardrobesForItem: (itemId: string) => Promise<WardrobeCollection[]>;
  getName: (collectionId: string | null | undefined) => string | null;
};

const WardrobeContext = createContext<WardrobeStoreValue | null>(null);

export function WardrobeProvider({ children }: { children: ReactNode }) {
  const [wardrobes, setWardrobes] = useState<WardrobeCollection[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setWardrobes(await listWardrobes(db));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load wardrobes.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const create = useCallback(
    async (name: string, description?: string | null) => {
      const created = await createWardrobe(name, description ?? null, db);
      await refresh();
      return created;
    },
    [refresh],
  );

  const rename = useCallback(
    async (id: string, name: string, description?: string | null) => {
      const renamed = await renameWardrobe(id, name, description ?? null, db);
      await refresh();
      return renamed;
    },
    [refresh],
  );

  const remove = useCallback(
    async (id: string) => {
      await deleteWardrobe(id, db);
      await refresh();
    },
    [refresh],
  );

  const addMembers = useCallback(
    async (collectionId: string, itemIds: string[]) => {
      const added = await addWardrobeMembers(collectionId, itemIds, db);
      await refresh();
      return added;
    },
    [refresh],
  );

  const removeMembers = useCallback(
    async (collectionId: string, itemIds: string[]) => {
      const removed = await removeWardrobeMembers(collectionId, itemIds, db);
      await refresh();
      return removed;
    },
    [refresh],
  );

  const getMemberIds = useCallback(
    (collectionId: string) => getWardrobeMemberIds(collectionId, db),
    [],
  );

  const getWardrobesForItemIds = useCallback(
    (itemId: string) => getWardrobesForItem(itemId, db),
    [],
  );

  /** Sync display-name lookup from the loaded list; null = All my closet
   * (only when the id itself is null/undefined) or unknown id. Callers
   * must never render "All my closet" for a non-null id that simply
   * isn't in the list yet — that is the false-fallback defect. */
  const getName = useCallback(
    (collectionId: string | null | undefined) => {
      if (!collectionId) return null;
      return wardrobes.find((w) => w.id === collectionId)?.name ?? null;
    },
    [wardrobes],
  );

  const value = useMemo<WardrobeStoreValue>(
    () => ({
      wardrobes,
      isLoading,
      error,
      refresh,
      create,
      rename,
      remove,
      addMembers,
      removeMembers,
      getMemberIds,
      getWardrobesForItem: getWardrobesForItemIds,
      getName,
    }),
    [
      wardrobes,
      isLoading,
      error,
      refresh,
      create,
      rename,
      remove,
      addMembers,
      removeMembers,
      getMemberIds,
      getWardrobesForItemIds,
      getName,
    ],
  );

  return <WardrobeContext.Provider value={value}>{children}</WardrobeContext.Provider>;
}

/** The shared wardrobe store. Must be used inside `<WardrobeProvider>`
 * (mounted in app/_layout.tsx, above the navigation tree). */
export function useWardrobes(): WardrobeStoreValue {
  const ctx = useContext(WardrobeContext);
  if (!ctx) {
    throw new Error('useWardrobes must be used inside <WardrobeProvider>.');
  }
  return ctx;
}
