// Wardrobe (Collection) repository (C01) — user-defined, purpose-built
// wardrobes inside the one authoritative closet. Follows the
// closet-items repository pattern: every function takes `database` as a
// required parameter and this file never imports expo-sqlite (even
// transitively), so tests run against a real better-sqlite3-backed DB
// via lib/db/__tests__/test-db.ts.
//
// The write discipline lives here, next to the SQL:
// - A wardrobe is a grouping of existing wardrobe items, NOT a second
//   inventory. Membership rows reference closet_items; they never
//   duplicate garment data.
// - softDeleteWardrobeCollection deletes the wardrobe's membership rows
//   in the same call (a soft-deleted row never fires the FK cascade, so
//   the memberships must go explicitly). Member garments are untouched.
// - addWardrobeCollectionMembers is idempotent: re-adding an item that
//   is already a member is a no-op (UNIQUE (collection_id,
//   closet_item_id)), and it returns how many rows were actually added.
// - Nothing here validates names (non-empty, unique among non-deleted
//   wardrobes) — that is the service layer's job
//   (services/wardrobes/wardrobe-service.ts).

import { eq, and, isNull, inArray, sql, asc } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { wardrobeCollections, wardrobeCollectionMemberships } from '../schema';
import { randomUuid } from '@/lib/uuid';

export type WardrobeCollectionRow = typeof wardrobeCollections.$inferSelect;
export type NewWardrobeCollectionRow = typeof wardrobeCollections.$inferInsert;
export type WardrobeCollectionMembershipRow = typeof wardrobeCollectionMemberships.$inferSelect;

export async function getWardrobeCollections(database: AnyVestureDb): Promise<WardrobeCollectionRow[]> {
  return database
    .select()
    .from(wardrobeCollections)
    .where(isNull(wardrobeCollections.deletedAt))
    .orderBy(asc(wardrobeCollections.createdAt));
}

export async function getWardrobeCollectionById(
  id: string,
  database: AnyVestureDb,
): Promise<WardrobeCollectionRow | null> {
  const rows = await database
    .select()
    .from(wardrobeCollections)
    .where(and(eq(wardrobeCollections.id, id), isNull(wardrobeCollections.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

export async function createWardrobeCollection(
  row: NewWardrobeCollectionRow,
  database: AnyVestureDb,
): Promise<WardrobeCollectionRow> {
  const rows = await database.insert(wardrobeCollections).values(row).returning();
  const created = rows[0];
  if (!created) throw new Error('createWardrobeCollection: insert returned no row');
  return created;
}

export async function updateWardrobeCollection(
  id: string,
  patch: Partial<NewWardrobeCollectionRow>,
  database: AnyVestureDb,
): Promise<WardrobeCollectionRow | null> {
  const rows = await database
    .update(wardrobeCollections)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(wardrobeCollections.id, id), isNull(wardrobeCollections.deletedAt)))
    .returning();
  return rows[0] ?? null;
}

/**
 * Soft-delete only, plus membership cleanup. Deleting a wardrobe removes
 * its membership rows — member garments stay in the closet untouched.
 * (FK ON DELETE CASCADE only fires on a hard delete, which never happens
 * for soft-deleted rows, so the memberships are deleted explicitly here.)
 */
export async function softDeleteWardrobeCollection(id: string, database: AnyVestureDb): Promise<void> {
  await database
    .update(wardrobeCollections)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(eq(wardrobeCollections.id, id));
  await database
    .delete(wardrobeCollectionMemberships)
    .where(eq(wardrobeCollectionMemberships.collectionId, id));
}

/**
 * Membership ids for one wardrobe, as a Set for the generation pool
 * filters (C04). Only counts memberships of a non-deleted wardrobe —
 * the join keeps a soft-deleted wardrobe's (already removed) memberships
 * from ever scoping generation.
 */
export async function getWardrobeCollectionItemIds(
  collectionId: string,
  database: AnyVestureDb,
): Promise<Set<string>> {
  const rows = await database
    .select({ closetItemId: wardrobeCollectionMemberships.closetItemId })
    .from(wardrobeCollectionMemberships)
    .innerJoin(wardrobeCollections, eq(wardrobeCollectionMemberships.collectionId, wardrobeCollections.id))
    .where(
      and(
        eq(wardrobeCollectionMemberships.collectionId, collectionId),
        isNull(wardrobeCollections.deletedAt),
      ),
    );
  return new Set(rows.map((r) => r.closetItemId));
}

/** Wardrobes (non-deleted) that contain the given item. */
export async function getWardrobeCollectionsForItem(
  itemId: string,
  database: AnyVestureDb,
): Promise<WardrobeCollectionRow[]> {
  return database
    .select({
      id: wardrobeCollections.id,
      name: wardrobeCollections.name,
      description: wardrobeCollections.description,
      createdAt: wardrobeCollections.createdAt,
      updatedAt: wardrobeCollections.updatedAt,
      deletedAt: wardrobeCollections.deletedAt,
    })
    .from(wardrobeCollections)
    .innerJoin(
      wardrobeCollectionMemberships,
      eq(wardrobeCollectionMemberships.collectionId, wardrobeCollections.id),
    )
    .where(
      and(eq(wardrobeCollectionMemberships.closetItemId, itemId), isNull(wardrobeCollections.deletedAt)),
    )
    .orderBy(asc(wardrobeCollections.createdAt));
}

/**
 * Add items to a wardrobe. Idempotent — items already in the wardrobe
 * are skipped (the UNIQUE (collection_id, closet_item_id) index), and
 * the return value is how many rows were actually added.
 */
export async function addWardrobeCollectionMembers(
  collectionId: string,
  itemIds: string[],
  database: AnyVestureDb,
): Promise<number> {
  if (itemIds.length === 0) return 0;
  const now = new Date();
  const rows = await database
    .insert(wardrobeCollectionMemberships)
    .values(
      itemIds.map((closetItemId) => ({
        id: randomUuid(),
        collectionId,
        closetItemId,
        addedAt: now,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: wardrobeCollectionMemberships.id });
  return rows.length;
}

/** Remove items from a wardrobe. Returns how many rows were removed. */
export async function removeWardrobeCollectionMembers(
  collectionId: string,
  itemIds: string[],
  database: AnyVestureDb,
): Promise<number> {
  if (itemIds.length === 0) return 0;
  const rows = await database
    .delete(wardrobeCollectionMemberships)
    .where(
      and(
        eq(wardrobeCollectionMemberships.collectionId, collectionId),
        inArray(wardrobeCollectionMemberships.closetItemId, itemIds),
      ),
    )
    .returning({ id: wardrobeCollectionMemberships.id });
  return rows.length;
}

/**
 * Member counts per non-deleted wardrobe, for the management UI
 * ("Business wardrobe · 42 items"). Wardrobes with no members are
 * absent from the map — callers treat a miss as 0.
 */
export async function getWardrobeCollectionMemberCounts(
  database: AnyVestureDb,
): Promise<Map<string, number>> {
  const rows = await database
    .select({
      collectionId: wardrobeCollectionMemberships.collectionId,
      count: sql<number>`count(*)`,
    })
    .from(wardrobeCollectionMemberships)
    .innerJoin(wardrobeCollections, eq(wardrobeCollectionMemberships.collectionId, wardrobeCollections.id))
    .where(isNull(wardrobeCollections.deletedAt))
    .groupBy(wardrobeCollectionMemberships.collectionId);
  return new Map(rows.map((r) => [r.collectionId, r.count]));
}
