// Wear-tracking repository (Project Rotation, Package 1) — see
// closet-items.repository.ts's header comment for the pattern every
// domain repository in this codebase follows (database as a required
// first-class param, no expo-sqlite import even transitively).
//
// wear_events / wear_event_items represent what was ACTUALLY worn —
// never week_plan_items/saved_outfits, which stay planned-only
// (ROTATION_DATA_MODEL.md §1). Two write-discipline rules live here,
// next to the SQL, exactly as the wardrobe-collections precedent does:
//
// - `upsertPlannedWearEvent` is the one idempotency rule from §4: a
//   'planned' wear event is delete-then-insert keyed on
//   (sourceWeekPlanItemId, wornDate) — matching
//   week-plan-items.repository.ts's own `upsertWeekPlanItemForDay`
//   pattern — so double-tapping "confirm" replaces, never duplicates.
//   SQLite/Drizzle has no partial-unique-index syntax in this codebase's
//   migrations, so this is enforced here, not as a DB constraint (there
//   is deliberately no unique index on wear_events — multiple ad-hoc
//   wear events on the same day are a real, required scenario).
// - `createAdHocWearEvent` always inserts a fresh row — two ad-hoc wear
//   events on the same day are two genuinely separate rows, never
//   merged.
//
// Both insert helpers write the event + its items in one
// `database.transaction(...)` call so a wear event is never left with a
// partial item list if the item insert fails.

import { eq, and, isNull, desc, inArray } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { wearEvents, wearEventItems } from '../schema';
import { randomUuid } from '@/lib/uuid';

export type WearEventRow = typeof wearEvents.$inferSelect;
export type NewWearEventRow = typeof wearEvents.$inferInsert;
export type WearEventItemRow = typeof wearEventItems.$inferSelect;
export type NewWearEventItemRow = typeof wearEventItems.$inferInsert;

/** Input shape for one logged piece — `id`/`wearEventId`/`createdAt` are assigned by the write helpers, never the caller. */
export type WearEventItemInput = Pick<NewWearEventItemRow, 'closetItemId' | 'itemLabelSnapshot' | 'role' | 'wasPlanned'>;

export type WearEventWithItems = WearEventRow & { items: WearEventItemRow[] };

export async function getWearEventById(id: string, database: AnyVestureDb): Promise<WearEventRow | null> {
  const rows = await database
    .select()
    .from(wearEvents)
    .where(and(eq(wearEvents.id, id), isNull(wearEvents.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

export async function getWearEventItems(wearEventId: string, database: AnyVestureDb): Promise<WearEventItemRow[]> {
  return database.select().from(wearEventItems).where(eq(wearEventItems.wearEventId, wearEventId));
}

export async function getWearEventWithItems(id: string, database: AnyVestureDb): Promise<WearEventWithItems | null> {
  const event = await getWearEventById(id, database);
  if (!event) return null;
  const items = await getWearEventItems(id, database);
  return { ...event, items };
}

/** Every non-deleted wear event logged for a given day (planned + ad-hoc), newest first — the "multiple outfits worn the same day" surface. */
export async function getWearEventsByDate(wornDate: string, database: AnyVestureDb): Promise<WearEventWithItems[]> {
  const events = await database
    .select()
    .from(wearEvents)
    .where(and(eq(wearEvents.wornDate, wornDate), isNull(wearEvents.deletedAt)))
    .orderBy(desc(wearEvents.createdAt));
  if (events.length === 0) return [];
  const allItems = await database
    .select()
    .from(wearEventItems)
    .where(
      inArray(
        wearEventItems.wearEventId,
        events.map((e) => e.id),
      ),
    );
  return events.map((event) => ({ ...event, items: allItems.filter((item) => item.wearEventId === event.id) }));
}

/** The idempotency lookup key for a planned confirmation — see module comment. */
export async function getPlannedWearEventForDay(
  sourceWeekPlanItemId: string,
  wornDate: string,
  database: AnyVestureDb,
): Promise<WearEventRow | null> {
  const rows = await database
    .select()
    .from(wearEvents)
    .where(
      and(
        eq(wearEvents.sourceType, 'planned'),
        eq(wearEvents.sourceWeekPlanItemId, sourceWeekPlanItemId),
        eq(wearEvents.wornDate, wornDate),
        isNull(wearEvents.deletedAt),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

// ── Transaction note ─────────────────────────────────────────────────────
// Both drizzle sessions this app actually runs on (better-sqlite3 for
// tests, expo-sqlite for the real on-device DB — lib/db/client.ts opens
// it via `openDatabaseSync`) implement `.transaction()` SYNCHRONOUSLY: the
// callback must be a plain function, not `async`, and must call a
// builder's synchronous terminal method (`.all()`/`.get()`/`.run()`)
// rather than `await`/`.then()` — an `async` callback makes
// better-sqlite3 throw "Transaction function cannot return a promise"
// (an async function's return value is always a Promise, which would let
// the transaction's BEGIN/COMMIT bracket close before the awaited work
// inside it has actually run). `AnyVestureDb` stays typed as the generic
// `'sync' | 'async'` union for every other (non-transactional) function
// in this file, matching this codebase's existing convention; inside a
// transaction callback specifically, `tx` is cast to the sync-only shape
// so `.all()` resolves to a real array type, not `T[] | Promise<T[]>`.
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import type * as schema from '../schema';
type SyncVestureDb = BaseSQLiteDatabase<'sync', unknown, typeof schema>;

// Takes `tx` (a transaction handle) and never opens its own transaction —
// both call sites below open exactly one transaction each and call this
// synchronously inside it. SQLite does not support nesting a second
// `.transaction()` inside an open one, so this helper is deliberately
// transaction-agnostic rather than each insert path opening its own.
function insertWearEventRowsSync(
  tx: SyncVestureDb,
  row: Omit<NewWearEventRow, 'id' | 'createdAt' | 'updatedAt'>,
  items: WearEventItemInput[],
): WearEventWithItems {
  const now = new Date();
  const id = randomUuid();
  const eventRows = tx.insert(wearEvents).values({ ...row, id, createdAt: now, updatedAt: now }).returning().all();
  const created = eventRows[0];
  if (!created) throw new Error('insertWearEventRowsSync: insert returned no row');
  const itemRows =
    items.length === 0
      ? []
      : tx
          .insert(wearEventItems)
          .values(items.map((item) => ({ ...item, id: randomUuid(), wearEventId: id, createdAt: now })))
          .returning()
          .all();
  return { ...created, items: itemRows };
}

/**
 * Upsert keyed on (sourceWeekPlanItemId, wornDate) for a 'planned'
 * confirmation. A TRUE in-place upsert — update the existing row and
 * replace its items — rather than delete-then-insert, so the event's id
 * stays STABLE across a re-confirmation or a correction. (An earlier
 * version of this function deliberately mirrored
 * `upsertWeekPlanItemForDay`'s delete-then-insert/fresh-id pattern, but
 * the wear-service layer built on top of this needs a stable id — e.g.
 * a UI "last logged event" reference, or Package 3's care-task seams
 * keying off a wear event id — so this was corrected to update-in-place
 * before Package 2 landed.)
 */
export async function upsertPlannedWearEvent(
  row: Omit<NewWearEventRow, 'id' | 'createdAt' | 'updatedAt' | 'sourceType'> & { sourceWeekPlanItemId: string },
  items: WearEventItemInput[],
  database: AnyVestureDb,
): Promise<WearEventWithItems> {
  return (database as unknown as SyncVestureDb).transaction((tx) => {
    const existingRows = tx
      .select()
      .from(wearEvents)
      .where(
        and(
          eq(wearEvents.sourceType, 'planned'),
          eq(wearEvents.sourceWeekPlanItemId, row.sourceWeekPlanItemId),
          eq(wearEvents.wornDate, row.wornDate),
        ),
      )
      .all();
    const existing = existingRows[0];
    if (!existing) return insertWearEventRowsSync(tx, { ...row, sourceType: 'planned' }, items);

    const now = new Date();
    const updatedRows = tx
      .update(wearEvents)
      .set({
        outfitLabel: row.outfitLabel,
        sourceRequestId: row.sourceRequestId ?? null,
        wasModified: row.wasModified,
        notes: row.notes ?? null,
        updatedAt: now,
        deletedAt: null,
      })
      .where(eq(wearEvents.id, existing.id))
      .returning()
      .all();
    const updated = updatedRows[0]!;
    tx.delete(wearEventItems).where(eq(wearEventItems.wearEventId, existing.id)).run();
    const itemRows =
      items.length === 0
        ? []
        : tx
            .insert(wearEventItems)
            .values(items.map((item) => ({ ...item, id: randomUuid(), wearEventId: existing.id, createdAt: now })))
            .returning()
            .all();
    return { ...updated, items: itemRows };
  });
}

/** Always a fresh row — two ad-hoc wear events on the same day are two genuinely separate rows (never merged, never upserted). */
export async function createAdHocWearEvent(
  row: Omit<NewWearEventRow, 'id' | 'createdAt' | 'updatedAt' | 'sourceType' | 'sourceWeekPlanItemId'>,
  items: WearEventItemInput[],
  database: AnyVestureDb,
): Promise<WearEventWithItems> {
  return (database as unknown as SyncVestureDb).transaction((tx) =>
    insertWearEventRowsSync(tx, { ...row, sourceType: 'ad-hoc', sourceWeekPlanItemId: null }, items),
  );
}

/** Full-event undo ("I didn't actually wear that") — soft-delete, same convention as closetItems/savedOutfits. */
export async function softDeleteWearEvent(id: string, database: AnyVestureDb): Promise<void> {
  const now = new Date();
  await database.update(wearEvents).set({ deletedAt: now, updatedAt: now }).where(eq(wearEvents.id, id));
}

/**
 * Correction ("I wore different pieces than I first logged") — replaces
 * an existing event's item list in place (event id stays stable) and
 * bumps `updatedAt`. Does not touch `wornDate`/`sourceType`/
 * `sourceWeekPlanItemId` — those aren't correctable via this path.
 */
export async function replaceWearEventItems(
  wearEventId: string,
  items: WearEventItemInput[],
  wasModified: boolean,
  database: AnyVestureDb,
): Promise<WearEventItemRow[]> {
  return (database as unknown as SyncVestureDb).transaction((tx) => {
    tx.delete(wearEventItems).where(eq(wearEventItems.wearEventId, wearEventId)).run();
    tx.update(wearEvents).set({ wasModified, updatedAt: new Date() }).where(eq(wearEvents.id, wearEventId)).run();
    if (items.length === 0) return [];
    const now = new Date();
    return tx
      .insert(wearEventItems)
      .values(items.map((item) => ({ ...item, id: randomUuid(), wearEventId, createdAt: now })))
      .returning()
      .all();
  });
}

/** Every non-deleted wear-event-item row referencing a garment, joined to its (non-deleted) parent event — the wear-service's projection-recompute read path. */
export async function getActiveWearEventItemsForClosetItem(
  closetItemId: string,
  database: AnyVestureDb,
): Promise<Array<{ item: WearEventItemRow; event: WearEventRow }>> {
  const rows = await database
    .select({ item: wearEventItems, event: wearEvents })
    .from(wearEventItems)
    .innerJoin(wearEvents, eq(wearEventItems.wearEventId, wearEvents.id))
    .where(and(eq(wearEventItems.closetItemId, closetItemId), isNull(wearEvents.deletedAt)));
  return rows;
}
