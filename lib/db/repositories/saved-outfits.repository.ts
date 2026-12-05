// See closet-items.repository.ts's header comment for the pattern this
// (and every other domain repository) follows.

import { eq, and, isNull, desc } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { savedOutfits } from '../schema';

export type SavedOutfitRow = typeof savedOutfits.$inferSelect;
export type NewSavedOutfitRow = typeof savedOutfits.$inferInsert;

export async function getSavedOutfits(database: AnyVestureDb): Promise<SavedOutfitRow[]> {
  return database
    .select()
    .from(savedOutfits)
    .where(isNull(savedOutfits.deletedAt))
    .orderBy(desc(savedOutfits.savedAt));
}

export async function getSavedOutfitById(id: string, database: AnyVestureDb): Promise<SavedOutfitRow | null> {
  const rows = await database
    .select()
    .from(savedOutfits)
    .where(and(eq(savedOutfits.id, id), isNull(savedOutfits.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

export async function createSavedOutfit(row: NewSavedOutfitRow, database: AnyVestureDb): Promise<SavedOutfitRow> {
  const rows = await database.insert(savedOutfits).values(row).returning();
  const created = rows[0];
  if (!created) throw new Error('createSavedOutfit: insert returned no row');
  return created;
}

export async function softDeleteSavedOutfit(id: string, database: AnyVestureDb): Promise<void> {
  await database.update(savedOutfits).set({ deletedAt: new Date() }).where(eq(savedOutfits.id, id));
}

/** Only rows for one generation surface ('create-a-look' | 'closet-only') -- see schema.ts's `source` column comment. */
export async function getSavedOutfitsBySource(source: string, database: AnyVestureDb): Promise<SavedOutfitRow[]> {
  return database
    .select()
    .from(savedOutfits)
    .where(and(eq(savedOutfits.source, source), isNull(savedOutfits.deletedAt)))
    .orderBy(desc(savedOutfits.savedAt));
}

/**
 * Replaces any existing row with the same id (the legacy AsyncStorage
 * array's "filter out the old entry, prepend the new one" semantics) --
 * also correctly un-deletes a row that was previously soft-deleted and is
 * now being saved again under the same id (a re-save of the same
 * requestId+tier after an earlier removal), since the update clause
 * explicitly clears deletedAt rather than leaving a stale tombstone in place.
 */
export async function upsertSavedOutfit(row: NewSavedOutfitRow, database: AnyVestureDb): Promise<SavedOutfitRow> {
  const rows = await database
    .insert(savedOutfits)
    .values(row)
    .onConflictDoUpdate({
      target: savedOutfits.id,
      set: {
        requestId: row.requestId,
        source: row.source,
        input: row.input,
        recommendation: row.recommendation,
        savedAt: row.savedAt,
        deletedAt: null,
      },
    })
    .returning();
  const upserted = rows[0];
  if (!upserted) throw new Error('upsertSavedOutfit: insert returned no row');
  return upserted;
}
