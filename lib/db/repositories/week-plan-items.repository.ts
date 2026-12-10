// See closet-items.repository.ts's header comment for the pattern this
// (and every other domain repository) follows.
//
// weekPlanItems has a UNIQUE index on dayKey (lib/db/schema.ts), with no
// partial/filtered condition excluding soft-deleted rows -- a soft-deleted
// row still occupies that day's unique slot, so "replace the day's
// assignment" and "remove this day" both use a real DELETE here rather
// than softDeleteSavedOutfit's deletedAt-stamp pattern. This matches the
// legacy AsyncStorage behavior exactly (array-filter removal was always
// permanent; soft-delete/undo was never a real feature of week-plan).

import { eq, and, isNull, asc } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { weekPlanItems } from '../schema';

export type WeekPlanItemRow = typeof weekPlanItems.$inferSelect;
export type NewWeekPlanItemRow = typeof weekPlanItems.$inferInsert;

export async function getWeekPlanItems(database: AnyVestureDb): Promise<WeekPlanItemRow[]> {
  return database
    .select()
    .from(weekPlanItems)
    .where(isNull(weekPlanItems.deletedAt))
    .orderBy(asc(weekPlanItems.dayKey));
}

/** Only rows for one generation surface ('create-a-look' | 'closet-only') -- see schema.ts's `source` column comment. */
export async function getWeekPlanItemsBySource(source: string, database: AnyVestureDb): Promise<WeekPlanItemRow[]> {
  return database
    .select()
    .from(weekPlanItems)
    .where(and(eq(weekPlanItems.source, source), isNull(weekPlanItems.deletedAt)))
    .orderBy(asc(weekPlanItems.dayKey));
}

export async function getWeekPlanItemByDayKey(dayKey: string, database: AnyVestureDb): Promise<WeekPlanItemRow | null> {
  const rows = await database
    .select()
    .from(weekPlanItems)
    .where(and(eq(weekPlanItems.dayKey, dayKey), isNull(weekPlanItems.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

/** Replaces whatever is currently assigned to this day (the schema's own unique-per-day slot semantic) -- deletes any existing row for the dayKey first (any source), then inserts the new one. */
export async function upsertWeekPlanItemForDay(row: NewWeekPlanItemRow, database: AnyVestureDb): Promise<WeekPlanItemRow> {
  await database.delete(weekPlanItems).where(eq(weekPlanItems.dayKey, row.dayKey));
  const rows = await database.insert(weekPlanItems).values(row).returning();
  const created = rows[0];
  if (!created) throw new Error('upsertWeekPlanItemForDay: insert returned no row');
  return created;
}

export async function removeWeekPlanItemByDayKey(dayKey: string, database: AnyVestureDb): Promise<void> {
  await database.delete(weekPlanItems).where(eq(weekPlanItems.dayKey, dayKey));
}

/** Hard-deletes every row whose dayKey is NOT in `keepDayKeys` -- the rolling 7-day retention window's housekeeping prune (never a user-initiated removal, so never soft-delete semantics either). */
export async function pruneWeekPlanItemsNotIn(keepDayKeys: string[], database: AnyVestureDb): Promise<void> {
  const rows = await getWeekPlanItems(database);
  const keepSet = new Set(keepDayKeys);
  const staleDayKeys = rows.map((row) => row.dayKey).filter((dayKey) => !keepSet.has(dayKey));
  for (const dayKey of staleDayKeys) {
    await database.delete(weekPlanItems).where(eq(weekPlanItems.dayKey, dayKey));
  }
}
