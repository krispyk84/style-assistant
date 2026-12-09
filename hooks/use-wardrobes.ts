// Shared wardrobe (collection) state (C02) — the one hook every wardrobe
// surface uses: Closet browsing, the creation-form "Use pieces from"
// selectors, the trip mode selector, and the wardrobe sheets themselves.
//
// The service layer (lib/wardrobes/wardrobe-service.ts) owns the rules
// (name validation, membership invariants); this hook owns only the
// loaded list + refresh-after-mutation. Production call sites pass the
// `db` singleton implicitly — the hook imports it from lib/db/client,
// so callers never thread a database through the UI. Mutations throw
// the service's user-facing error to the caller (sheets render
// error.message inline); refresh failures land in `error` instead.
import { useCallback, useEffect, useState } from 'react';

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

export function useWardrobes() {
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

  /** Sync display-name lookup from the loaded list; null = All my closet. */
  const getName = useCallback(
    (collectionId: string | null | undefined) => {
      if (!collectionId) return null;
      return wardrobes.find((w) => w.id === collectionId)?.name ?? null;
    },
    [wardrobes],
  );

  return {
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
  };
}
