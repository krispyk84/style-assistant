// Wear-decline repository — Project Rotation, Daily Cycle package. See
// wear-events.repository.ts's header comment for this codebase's
// repository pattern (database as a required first-class param, no
// expo-sqlite import even transitively). wear_declines is deliberately a
// separate, much simpler table from wear_events — a decline is "no wear
// happened," never a wear event with zero items.

import { eq, and, isNull, desc } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { wearDeclines } from '../schema';
import { randomUuid } from '@/lib/uuid';

export type WearDeclineRow = typeof wearDeclines.$inferSelect;
export type NewWearDeclineRow = typeof wearDeclines.$inferInsert;

/** The most recent non-deleted decline logged for a day, if any — a day can only ever have one active decline at a time (delete-then-insert on re-decline, same upsert spirit as week_plan_items). */
export async function getActiveDeclineForDate(dayKey: string, database: AnyVestureDb): Promise<WearDeclineRow | null> {
  const rows = await database
    .select()
    .from(wearDeclines)
    .where(and(eq(wearDeclines.dayKey, dayKey), isNull(wearDeclines.deletedAt)))
    .orderBy(desc(wearDeclines.declinedAt))
    .limit(1);
  return rows[0] ?? null;
}

/** Always a fresh row — any prior active decline for this exact dayKey is soft-deleted first, so there is never more than one active decline per day. */
export async function insertDecline(
  row: Omit<NewWearDeclineRow, 'id' | 'createdAt' | 'deletedAt'>,
  database: AnyVestureDb,
): Promise<WearDeclineRow> {
  const now = new Date();
  await database
    .update(wearDeclines)
    .set({ deletedAt: now })
    .where(and(eq(wearDeclines.dayKey, row.dayKey), isNull(wearDeclines.deletedAt)));
  const created = await database
    .insert(wearDeclines)
    .values({ ...row, id: randomUuid(), createdAt: now })
    .returning();
  const result = created[0];
  if (!result) throw new Error('insertDecline: insert returned no row');
  return result;
}

/** "I did wear it after all" — soft-delete, same convention as wear_events. */
export async function softDeleteDecline(id: string, database: AnyVestureDb): Promise<void> {
  await database.update(wearDeclines).set({ deletedAt: new Date() }).where(eq(wearDeclines.id, id));
}
