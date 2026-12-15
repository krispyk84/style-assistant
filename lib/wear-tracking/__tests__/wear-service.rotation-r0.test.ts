// ── Rotation R0 pre-implementation fixture — NOT currently passing coverage ──
// Targets `lib/wear-tracking/wear-service.ts` (Package 2 of
// ROTATION_DATA_MODEL.md §7), which does not exist yet. Every `describe`
// block below SKIPS itself (with a clear console reason) until that module
// is built — this file documents the exact expected behavior so the real
// implementation can be driven directly against these fixtures, not a
// stand-in for working coverage today. See ROTATION_TEST_PLAN.md.
import { describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '../../db/__tests__/test-db';
import { createClosetItem } from '../../db/repositories/closet-items.repository';
import { upsertWeekPlanItemForDay } from '../../db/repositories/week-plan-items.repository';
import { tryImportPendingModule } from '../../__tests__/rotation-r0-pending-module';

type WearServiceModule = typeof import('../wear-service');

const wearService = await tryImportPendingModule<WearServiceModule>(() => import('../wear-service'));
if (!wearService) {
  console.warn('[Rotation R0] lib/wear-tracking/wear-service.ts does not exist yet — skipping wear-service.rotation-r0.test.ts.');
}

async function seedPlannedDay(db: TestDb, overrides: { itemId?: string } = {}) {
  const now = new Date();
  const item = await createClosetItem(
    { id: overrides.itemId ?? 'item-navy-blazer', title: 'Navy Blazer', category: 'Blazer', savedAt: now, createdAt: now, updatedAt: now } as never,
    db,
  );
  // Package 1's repository now exists (wear_events.sourceWeekPlanItemId is
  // a real, enforced FK onto week_plan_items.id) — a real row is seeded
  // here, superseding this fixture's original "omitted" comment.
  // Deliberately in the past relative to any plausible test run — this
  // fixture predates `logWearEvent`'s future-date validation (one of the
  // R0 approval doc's approved decisions, implemented in Package 2), and
  // its original hardcoded date was in the future by the time Package 2
  // actually landed, which the validation correctly rejected. Fixed here
  // rather than relaxing the validation.
  const dayKey = '2026-06-15';
  const weekPlanItem = await upsertWeekPlanItemForDay(
    {
      id: 'wp-monday',
      dayKey,
      dayLabel: dayKey,
      source: 'create-a-look',
      requestId: 'request-wp-monday',
      input: {},
      recommendation: {},
      assignedAt: now,
    },
    db,
  );
  return { item, weekPlanItemId: weekPlanItem.id, dayKey };
}

describe.skipIf(!wearService)('wear-service — logging and correction (Rotation R0, Workstream D scenarios 1-5)', () => {
  it('scenario 1: logging an unchanged outfit creates a wear_event with wasModified=false and every item wasPlanned=true', async () => {
    const db = createTestDb();
    const { item, weekPlanItemId, dayKey } = await seedPlannedDay(db);
    const event = await wearService!.logWearEvent(
      {
        sourceType: 'planned',
        sourceWeekPlanItemId: weekPlanItemId,
        wornDate: dayKey,
        outfitLabel: 'Navy Blazer Look',
        items: [{ closetItemId: item.id, role: 'anchor', wasPlanned: true }],
      },
      db,
    );
    expect(event.wasModified).toBe(false);
    expect(event.items.every((i: { wasPlanned: boolean }) => i.wasPlanned)).toBe(true);
  });

  it('scenario 2: logging a modified outfit (a substituted or added piece) sets wasModified=true and marks only the changed item wasPlanned=false', async () => {
    const db = createTestDb();
    const { item, weekPlanItemId, dayKey } = await seedPlannedDay(db);
    const substituteId = 'item-grey-trousers';
    await createClosetItem({ id: substituteId, title: 'Grey Trousers', category: 'Trousers', savedAt: new Date(), createdAt: new Date(), updatedAt: new Date() } as never, db);
    const event = await wearService!.logWearEvent(
      {
        sourceType: 'planned',
        sourceWeekPlanItemId: weekPlanItemId,
        wornDate: dayKey,
        outfitLabel: 'Navy Blazer Look',
        items: [
          { closetItemId: item.id, role: 'anchor', wasPlanned: true },
          { closetItemId: substituteId, role: 'key-piece', wasPlanned: false },
        ],
      },
      db,
    );
    expect(event.wasModified).toBe(true);
    expect(event.items.find((i: { closetItemId: string | null }) => i.closetItemId === substituteId)?.wasPlanned).toBe(false);
  });

  it('scenario 3: a second confirmation of the same planned day upserts in place — no duplicate wear_event, per ROTATION_DATA_MODEL.md §4', async () => {
    const db = createTestDb();
    const { item, weekPlanItemId, dayKey } = await seedPlannedDay(db);
    const input = {
      sourceType: 'planned' as const,
      sourceWeekPlanItemId: weekPlanItemId,
      wornDate: dayKey,
      outfitLabel: 'Navy Blazer Look',
      items: [{ closetItemId: item.id, role: 'anchor' as const, wasPlanned: true }],
    };
    const first = await wearService!.logWearEvent(input, db);
    const second = await wearService!.logWearEvent(input, db);
    expect(second.id).toBe(first.id);
    expect(await wearService!.listWearEventsForDate(dayKey, db)).toHaveLength(1);
  });

  it('scenario 4: a second AD-HOC wear event on the same day is a genuinely separate row, never collapsed with the first', async () => {
    const db = createTestDb();
    const { item, dayKey } = await seedPlannedDay(db);
    await wearService!.logWearEvent(
      { sourceType: 'ad-hoc', wornDate: dayKey, outfitLabel: 'Morning gym fit', items: [{ closetItemId: item.id, role: 'anchor', wasPlanned: false }] },
      db,
    );
    await wearService!.logWearEvent(
      { sourceType: 'ad-hoc', wornDate: dayKey, outfitLabel: 'Evening dinner fit', items: [{ closetItemId: item.id, role: 'anchor', wasPlanned: false }] },
      db,
    );
    expect(await wearService!.listWearEventsForDate(dayKey, db)).toHaveLength(2);
  });

  it('scenario 5: undo soft-deletes the wear_event; correction edits items in place and reverses/reapplies the garment wear counters', async () => {
    const db = createTestDb();
    const { item, weekPlanItemId, dayKey } = await seedPlannedDay(db);
    const event = await wearService!.logWearEvent(
      { sourceType: 'planned', sourceWeekPlanItemId: weekPlanItemId, wornDate: dayKey, outfitLabel: 'Navy Blazer Look', items: [{ closetItemId: item.id, role: 'anchor', wasPlanned: true }] },
      db,
    );
    const afterLog = await wearService!.getGarmentWearCounter(item.id, db);
    expect(afterLog).toBe(1);

    await wearService!.undoWearEvent(event.id, db);
    expect(await wearService!.listWearEventsForDate(dayKey, db)).toHaveLength(0);
    expect(await wearService!.getGarmentWearCounter(item.id, db)).toBe(0); // reversed, not left incremented

    const relogged = await wearService!.logWearEvent(
      { sourceType: 'planned', sourceWeekPlanItemId: weekPlanItemId, wornDate: dayKey, outfitLabel: 'Navy Blazer Look', items: [{ closetItemId: item.id, role: 'anchor', wasPlanned: true }] },
      db,
    );
    const substituteId = 'item-knit-polo';
    await createClosetItem({ id: substituteId, title: 'Knit Polo', category: 'Polo', savedAt: new Date(), createdAt: new Date(), updatedAt: new Date() } as never, db);
    await wearService!.correctWearEvent(relogged.id, { items: [{ closetItemId: substituteId, role: 'anchor', wasPlanned: false }] }, db);
    expect(await wearService!.getGarmentWearCounter(item.id, db)).toBe(0); // reversed off the original garment
    expect(await wearService!.getGarmentWearCounter(substituteId, db)).toBe(1); // reapplied to the corrected one
  });
});
