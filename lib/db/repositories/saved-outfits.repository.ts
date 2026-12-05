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
