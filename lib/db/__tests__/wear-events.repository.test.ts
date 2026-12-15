import { describe, it, expect } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb, type TestDb } from './test-db';
import {
  getWearEventById,
  getWearEventWithItems,
  getWearEventsByDate,
  getPlannedWearEventForDay,
  upsertPlannedWearEvent,
  createAdHocWearEvent,
  softDeleteWearEvent,
  replaceWearEventItems,
  getActiveWearEventItemsForClosetItem,
} from '../repositories/wear-events.repository';
import { createClosetItem } from '../repositories/closet-items.repository';
import { upsertWeekPlanItemForDay } from '../repositories/week-plan-items.repository';
import { randomUuid } from '@/lib/uuid';

// ── Why this file exists ─────────────────────────────────────────────────────
// Project Rotation Package 1 — pins the repository-level invariants the
// wear service (Package 2) depends on: the planned-event upsert never
// duplicates, ad-hoc events never collide, a soft-deleted event
// disappears from active reads but its rows survive physically (undo
// stays recoverable at the data layer even though Package 2 exposes no
// "redo" API yet), and cascade/garment-removal shapes match
// ROTATION_DATA_MODEL.md §2/§5.3.

function freshItem(overrides: { id?: string; title?: string } = {}) {
  const now = new Date();
  return { id: overrides.id ?? `item-${randomUuid()}`, title: overrides.title ?? 'Navy Blazer', category: 'Blazer', savedAt: now, createdAt: now, updatedAt: now };
}

async function seedItem(db: TestDb, overrides: { id?: string; title?: string } = {}) {
  return createClosetItem(freshItem(overrides), db);
}

async function seedWeekPlanItem(db: TestDb, dayKey: string) {
  const now = new Date();
  const created = await upsertWeekPlanItemForDay(
    {
      id: `week-plan-${randomUuid()}`,
      dayKey,
      dayLabel: dayKey,
      source: 'create-a-look',
      requestId: `request-${randomUuid()}`,
      input: {},
      recommendation: {},
      assignedAt: now,
    },
    db,
  );
  return created.id;
}

describe('wear events (migration 0007)', () => {
  it('creates an ad-hoc wear event with items and reads it back', async () => {
    const db: TestDb = createTestDb();
    const item = await seedItem(db);
    const created = await createAdHocWearEvent(
      { wornDate: '2026-12-10', outfitLabel: 'Weekend layers', notes: null },
      [{ closetItemId: item.id, itemLabelSnapshot: item.title, role: 'anchor', wasPlanned: false }],
      db,
    );
    expect(created.sourceType).toBe('ad-hoc');
    expect(created.sourceWeekPlanItemId).toBeNull();
    expect(created.items).toHaveLength(1);

    const fetched = await getWearEventWithItems(created.id, db);
    expect(fetched?.items[0]?.closetItemId).toBe(item.id);
  });

  it('two ad-hoc events on the same day are two separate rows, never merged', async () => {
    const db: TestDb = createTestDb();
    const item = await seedItem(db);
    await createAdHocWearEvent({ wornDate: '2026-12-11', outfitLabel: 'Morning look', notes: null }, [
      { closetItemId: item.id, itemLabelSnapshot: item.title, role: 'anchor', wasPlanned: false },
    ], db);
    await createAdHocWearEvent({ wornDate: '2026-12-11', outfitLabel: 'Evening look', notes: null }, [
      { closetItemId: item.id, itemLabelSnapshot: item.title, role: 'anchor', wasPlanned: false },
    ], db);

    const events = await getWearEventsByDate('2026-12-11', db);
    expect(events).toHaveLength(2);
  });

  it('upsertPlannedWearEvent is idempotent — re-confirming the same plan+day replaces rather than duplicates', async () => {
    const db: TestDb = createTestDb();
    const item = await seedItem(db);
    const planId = await seedWeekPlanItem(db, '2026-12-12');

    const first = await upsertPlannedWearEvent(
      { wornDate: '2026-12-12', sourceWeekPlanItemId: planId, outfitLabel: 'Office look', wasModified: false, notes: null },
      [{ closetItemId: item.id, itemLabelSnapshot: item.title, role: 'anchor', wasPlanned: true }],
      db,
    );
    const second = await upsertPlannedWearEvent(
      { wornDate: '2026-12-12', sourceWeekPlanItemId: planId, outfitLabel: 'Office look', wasModified: false, notes: null },
      [{ closetItemId: item.id, itemLabelSnapshot: item.title, role: 'anchor', wasPlanned: true }],
      db,
    );

    expect(second.id).toBe(first.id); // true in-place upsert — the event id stays stable across re-confirmation
    const events = await getWearEventsByDate('2026-12-12', db);
    expect(events).toHaveLength(1); // and only ONE row ever exists for this (plan, day) pair
    expect(events[0]!.id).toBe(second.id);
  });

  it('re-confirming a planned day after it was undone (soft-deleted) revives the same row rather than erroring or duplicating', async () => {
    const db: TestDb = createTestDb();
    const item = await seedItem(db);
    const planId = await seedWeekPlanItem(db, '2026-12-19');
    const first = await upsertPlannedWearEvent(
      { wornDate: '2026-12-19', sourceWeekPlanItemId: planId, outfitLabel: 'Look A', wasModified: false, notes: null },
      [{ closetItemId: item.id, itemLabelSnapshot: item.title, role: 'anchor', wasPlanned: true }],
      db,
    );
    await softDeleteWearEvent(first.id, db);
    expect(await getWearEventsByDate('2026-12-19', db)).toHaveLength(0);

    const revived = await upsertPlannedWearEvent(
      { wornDate: '2026-12-19', sourceWeekPlanItemId: planId, outfitLabel: 'Look A', wasModified: false, notes: null },
      [{ closetItemId: item.id, itemLabelSnapshot: item.title, role: 'anchor', wasPlanned: true }],
      db,
    );
    expect(revived.id).toBe(first.id);
    expect(await getWearEventsByDate('2026-12-19', db)).toHaveLength(1);
  });

  it('a different planned day for the same plan item does not collide with another day', async () => {
    const db: TestDb = createTestDb();
    const item = await seedItem(db);
    const planId = await seedWeekPlanItem(db, '2026-12-13');
    await upsertPlannedWearEvent(
      { wornDate: '2026-12-13', sourceWeekPlanItemId: planId, outfitLabel: 'Look A', wasModified: false, notes: null },
      [{ closetItemId: item.id, itemLabelSnapshot: item.title, role: 'anchor', wasPlanned: true }],
      db,
    );
    const found13 = await getPlannedWearEventForDay(planId, '2026-12-13', db);
    const found14 = await getPlannedWearEventForDay(planId, '2026-12-14', db);
    expect(found13).not.toBeNull();
    expect(found14).toBeNull();
  });

  it('multiple legitimate outfits worn the same day coexist (one planned confirmation + ad-hoc events)', async () => {
    const db: TestDb = createTestDb();
    const item = await seedItem(db);
    const planId = await seedWeekPlanItem(db, '2026-12-15');
    await upsertPlannedWearEvent(
      { wornDate: '2026-12-15', sourceWeekPlanItemId: planId, outfitLabel: 'Planned gym look', wasModified: false, notes: null },
      [{ closetItemId: item.id, itemLabelSnapshot: item.title, role: 'anchor', wasPlanned: true }],
      db,
    );
    await createAdHocWearEvent({ wornDate: '2026-12-15', outfitLabel: 'Changed for dinner', notes: null }, [
      { closetItemId: item.id, itemLabelSnapshot: item.title, role: 'anchor', wasPlanned: false },
    ], db);

    const events = await getWearEventsByDate('2026-12-15', db);
    expect(events).toHaveLength(2);
    expect(events.map((e) => e.sourceType).sort()).toEqual(['ad-hoc', 'planned']);
  });

  it('soft-deleting a wear event (undo) removes it from active reads without deleting its item rows', async () => {
    const db: TestDb = createTestDb();
    const item = await seedItem(db);
    const created = await createAdHocWearEvent({ wornDate: '2026-12-16', outfitLabel: 'Accidental tap', notes: null }, [
      { closetItemId: item.id, itemLabelSnapshot: item.title, role: 'anchor', wasPlanned: false },
    ], db);

    await softDeleteWearEvent(created.id, db);

    expect(await getWearEventById(created.id, db)).toBeNull();
    expect(await getWearEventsByDate('2026-12-16', db)).toHaveLength(0);
    const activeItemRows = await getActiveWearEventItemsForClosetItem(item.id, db);
    expect(activeItemRows).toHaveLength(0); // joined through the non-deleted event, so it's correctly excluded too
  });

  it('replaceWearEventItems corrects which garments were worn without creating a second event', async () => {
    const db: TestDb = createTestDb();
    const itemA = await seedItem(db, { title: 'Navy Blazer' });
    const itemB = await seedItem(db, { title: 'Grey Trousers' });
    const created = await createAdHocWearEvent({ wornDate: '2026-12-17', outfitLabel: 'Original look', notes: null }, [
      { closetItemId: itemA.id, itemLabelSnapshot: itemA.title, role: 'anchor', wasPlanned: false },
    ], db);

    await replaceWearEventItems(created.id, [{ closetItemId: itemB.id, itemLabelSnapshot: itemB.title, role: 'anchor', wasPlanned: false }], true, db);

    const corrected = await getWearEventWithItems(created.id, db);
    expect(corrected?.items).toHaveLength(1);
    expect(corrected?.items[0]?.closetItemId).toBe(itemB.id);
    expect(corrected?.wasModified).toBe(true);
    const events = await getWearEventsByDate('2026-12-17', db);
    expect(events).toHaveLength(1); // correction, not a second event
  });

  it('wear_event_items.closetItemId goes null (not cascade-deleted) when the garment is hard-deleted — history survives', async () => {
    const db: TestDb = createTestDb();
    const item = await seedItem(db);
    const created = await createAdHocWearEvent({ wornDate: '2026-12-18', outfitLabel: 'Soon-to-be-removed garment look', notes: null }, [
      { closetItemId: item.id, itemLabelSnapshot: item.title, role: 'anchor', wasPlanned: false },
    ], db);

    // A real hard delete (not the app's own soft-delete) — e.g. a future GDPR purge. The FK's onDelete:'set null' is what Package 1 guarantees here.
    await db.run(sql`DELETE FROM closet_items WHERE id = ${item.id}`);

    const stillThere = await getWearEventWithItems(created.id, db);
    expect(stillThere?.items).toHaveLength(1);
    expect(stillThere?.items[0]?.closetItemId).toBeNull();
    expect(stillThere?.items[0]?.itemLabelSnapshot).toBe(item.title); // denormalized snapshot keeps the history readable
  });
});
