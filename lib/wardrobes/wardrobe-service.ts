// Wardrobe (Collection) service (C01/C02) — the business rules for
// user-defined wardrobes, kept next to the SQL they guard.
//
// A wardrobe is a named grouping of existing wardrobe items, NOT a
// second inventory: membership rows reference closet_items and never
// duplicate garment data. The rules enforced here:
// - Names are trimmed, non-empty, and unique (case-insensitive) among
//   non-deleted wardrobes. Duplicates are a user-facing error, not a
//   silent overwrite.
// - Deleting a wardrobe removes its membership rows only; member
//   garments stay in the closet (the repository does the cleanup).
// - Adding members only accepts ids of existing, non-deleted closet
//   items; unknown ids are skipped (the UI only ever passes ids from
//   the loaded closet, so this is defensive).
// - Suggestions are deliberately NOT here: manual-first (C02). If a
//   deterministic suggestion rule is added later, it lives in
//   domain/closet/ and is review-only — never auto-applied, never
//   dependent on audit data.
//
// Every function takes `database` as a parameter (following the
// repository pattern) so tests run against a real better-sqlite3-backed
// DB via lib/db/__tests__/test-db.ts; production call sites pass the
// `db` singleton from lib/db/client. Errors are thrown with user-facing
// messages — the caller displays error.message as-is.

import { getClosetItems } from '@/lib/db/repositories/closet-items.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import {
  getWardrobeCollections,
  getWardrobeCollectionById,
  createWardrobeCollection,
  updateWardrobeCollection,
  softDeleteWardrobeCollection,
  getWardrobeCollectionItemIds,
  getWardrobeCollectionsForItem,
  addWardrobeCollectionMembers,
  removeWardrobeCollectionMembers,
  getWardrobeCollectionMemberCounts,
  type WardrobeCollectionRow,
} from '@/lib/db/repositories/collections.repository';
import { randomUuid } from '@/lib/uuid';

export type WardrobeCollection = {
  id: string;
  name: string;
  description: string | null;
  /** ISO-8601. */
  createdAt: string;
  /** ISO-8601. */
  updatedAt: string;
  memberCount: number;
};

function toWardrobeCollection(row: WardrobeCollectionRow, memberCount: number): WardrobeCollection {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    memberCount,
  };
}

function validateWardrobeName(name: string, existing: WardrobeCollectionRow[], excludeId?: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0) throw new Error('Give the wardrobe a name.');
  const clash = existing.find(
    (w) => w.id !== excludeId && w.name.trim().toLowerCase() === trimmed.toLowerCase(),
  );
  if (clash) throw new Error(`A wardrobe called “${trimmed}” already exists.`);
  return trimmed;
}

export async function listWardrobes(database: AnyVestureDb): Promise<WardrobeCollection[]> {
  const [rows, counts] = await Promise.all([
    getWardrobeCollections(database),
    getWardrobeCollectionMemberCounts(database),
  ]);
  return rows.map((row) => toWardrobeCollection(row, counts.get(row.id) ?? 0));
}

export async function getWardrobe(
  id: string,
  database: AnyVestureDb,
): Promise<WardrobeCollection | null> {
  const [row, counts] = await Promise.all([
    getWardrobeCollectionById(id, database),
    getWardrobeCollectionMemberCounts(database),
  ]);
  if (!row) return null;
  return toWardrobeCollection(row, counts.get(row.id) ?? 0);
}

export async function createWardrobe(
  name: string,
  description: string | null,
  database: AnyVestureDb,
): Promise<WardrobeCollection> {
  const existing = await getWardrobeCollections(database);
  const trimmed = validateWardrobeName(name, existing);
  const now = new Date();
  const row = await createWardrobeCollection(
    {
      id: randomUuid(),
      name: trimmed,
      description: description?.trim() ? description.trim() : null,
      createdAt: now,
      updatedAt: now,
    },
    database,
  );
  return toWardrobeCollection(row, 0);
}

export async function renameWardrobe(
  id: string,
  name: string,
  description: string | null,
  database: AnyVestureDb,
): Promise<WardrobeCollection> {
  const [existing, row] = await Promise.all([
    getWardrobeCollections(database),
    getWardrobeCollectionById(id, database),
  ]);
  if (!row) throw new Error('That wardrobe no longer exists.');
  const trimmed = validateWardrobeName(name, existing, id);
  const updated = await updateWardrobeCollection(
    id,
    { name: trimmed, description: description?.trim() ? description.trim() : null },
    database,
  );
  if (!updated) throw new Error('That wardrobe no longer exists.');
  const counts = await getWardrobeCollectionMemberCounts(database);
  return toWardrobeCollection(updated, counts.get(id) ?? 0);
}

export async function deleteWardrobe(id: string, database: AnyVestureDb): Promise<void> {
  const row = await getWardrobeCollectionById(id, database);
  if (!row) return;
  await softDeleteWardrobeCollection(id, database);
}

/**
 * Add items to a wardrobe. Returns how many were actually added
 * (already-members and unknown ids are skipped). Throws when the
 * wardrobe does not exist.
 */
export async function addWardrobeMembers(
  collectionId: string,
  itemIds: string[],
  database: AnyVestureDb,
): Promise<number> {
  const row = await getWardrobeCollectionById(collectionId, database);
  if (!row) throw new Error('That wardrobe no longer exists.');
  if (itemIds.length === 0) return 0;
  const items = await getClosetItems(database);
  const knownIds = new Set(items.map((item) => item.id));
  const validIds = [...new Set(itemIds)].filter((id) => knownIds.has(id));
  return addWardrobeCollectionMembers(collectionId, validIds, database);
}

/** Remove items from a wardrobe. Returns how many were actually removed. */
export async function removeWardrobeMembers(
  collectionId: string,
  itemIds: string[],
  database: AnyVestureDb,
): Promise<number> {
  const row = await getWardrobeCollectionById(collectionId, database);
  if (!row) throw new Error('That wardrobe no longer exists.');
  return removeWardrobeCollectionMembers(collectionId, [...new Set(itemIds)], database);
}

/** Membership ids for one wardrobe, as a Set (the C04 pool-filter input). */
export async function getWardrobeMemberIds(
  collectionId: string,
  database: AnyVestureDb,
): Promise<Set<string>> {
  return getWardrobeCollectionItemIds(collectionId, database);
}

/** Wardrobes (non-deleted) that contain the given item. */
export async function getWardrobesForItem(
  itemId: string,
  database: AnyVestureDb,
): Promise<WardrobeCollection[]> {
  const [rows, counts] = await Promise.all([
    getWardrobeCollectionsForItem(itemId, database),
    getWardrobeCollectionMemberCounts(database),
  ]);
  return rows.map((row) => toWardrobeCollection(row, counts.get(row.id) ?? 0));
}
