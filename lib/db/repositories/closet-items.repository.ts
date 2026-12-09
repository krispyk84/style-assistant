// Reference repository implementation for Phase 2 of the local-first
// migration -- the pattern every other domain's repository (saved
// outfits, trips, fragrances, ...) follows once each is migrated in a
// later phase. This is the LIVE store since the Phase 5/6 cutover:
// services/closet/local-first-closet-service.ts reads and writes through
// here (the "not yet called by any screen" note that used to live here
// went stale at that cutover).
//
// Every function takes `database` as a REQUIRED first-class parameter
// rather than importing lib/db/client.ts's singleton directly (even as a
// default-parameter fallback) -- this file must not import expo-sqlite at
// all, even transitively, because expo-sqlite pulls in react-native,
// whose Flow syntax vitest's transform cannot parse. A default parameter
// doesn't avoid this: the import that supplies the default is evaluated
// the moment this module loads, whether or not the default is ever used.
// Production call sites import `db` from '../client' themselves and pass
// it in; lib/db/__tests__/test-db.ts supplies a real (not mocked)
// better-sqlite3-backed instance for tests.

import { eq, and, isNull, desc } from 'drizzle-orm';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import * as schema from '../schema';
import { closetItems } from '../schema';

export type AnyVestureDb = BaseSQLiteDatabase<'sync' | 'async', unknown, typeof schema>;

export type ClosetItemRow = typeof closetItems.$inferSelect;
export type NewClosetItemRow = typeof closetItems.$inferInsert;

export async function getClosetItems(database: AnyVestureDb): Promise<ClosetItemRow[]> {
  return database
    .select()
    .from(closetItems)
    .where(isNull(closetItems.deletedAt))
    .orderBy(desc(closetItems.savedAt));
}

export async function getClosetItemById(id: string, database: AnyVestureDb): Promise<ClosetItemRow | null> {
  const rows = await database
    .select()
    .from(closetItems)
    .where(and(eq(closetItems.id, id), isNull(closetItems.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

export async function createClosetItem(row: NewClosetItemRow, database: AnyVestureDb): Promise<ClosetItemRow> {
  const rows = await database.insert(closetItems).values(row).returning();
  const created = rows[0];
  if (!created) throw new Error('createClosetItem: insert returned no row');
  return created;
}

export async function updateClosetItem(
  id: string,
  patch: Partial<NewClosetItemRow>,
  database: AnyVestureDb,
): Promise<ClosetItemRow | null> {
  const rows = await database
    .update(closetItems)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(closetItems.id, id), isNull(closetItems.deletedAt)))
    .returning();
  return rows[0] ?? null;
}

/**
 * Soft-delete only -- the caller is responsible for deleting the item's
 * actual image files (uploadedImagePath/sketchImagePath) in the same
 * operation once Phase 3's file-storage layer exists. Never silently
 * orphan a file by deleting only the row.
 */
export async function softDeleteClosetItem(id: string, database: AnyVestureDb): Promise<void> {
  await database.update(closetItems).set({ deletedAt: new Date() }).where(eq(closetItems.id, id));
}

export async function incrementClosetItemAnchorCount(id: string, database: AnyVestureDb): Promise<void> {
  const current = await getClosetItemById(id, database);
  if (!current) return;
  await database
    .update(closetItems)
    .set({ timesAnchored: current.timesAnchored + 1, lastAnchoredAt: new Date(), updatedAt: new Date() })
    .where(eq(closetItems.id, id));
}

/**
 * Startup reconciliation (R4-W): an item saved with a `pending` sketch
 * stays pending forever — the in-memory sketch-job registry is gone on
 * restart, so nothing ever resolves it (review-b §d). Flip any non-deleted
 * closetItems row still `pending` to retryable `failed`, so the UI offers
 * retry instead of a spinner that never resolves. Runs once per cold start
 * from AppSessionProvider's startup effect, alongside
 * ensureSeasonalTrends. Safe: no live generation writes 'pending' to this
 * row — generateItemSketch resolves the in-memory job first and the row is
 * only created afterwards with ready/failed — so this cannot clobber an
 * in-flight generation. Returns the number of rows flipped.
 */
export async function reconcileStaleClosetSketches(database: AnyVestureDb): Promise<number> {
  const rows = await database
    .update(closetItems)
    .set({ sketchStatus: 'failed', updatedAt: new Date() })
    .where(and(eq(closetItems.sketchStatus, 'pending'), isNull(closetItems.deletedAt)))
    .returning({ id: closetItems.id });
  return rows.length;
}
