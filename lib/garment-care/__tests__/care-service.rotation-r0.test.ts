// ── Rotation R0 pre-implementation fixture — NOT currently passing coverage ──
// Targets `lib/garment-care/care-service.ts` (Package 3 of
// ROTATION_DATA_MODEL.md §7). Skips itself until that module exists — see
// the header of wear-service.rotation-r0.test.ts for the pattern/rationale.
import { describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '../../db/__tests__/test-db';
import { createClosetItem } from '../../db/repositories/closet-items.repository';
import { tryImportPendingModule } from '../../__tests__/rotation-r0-pending-module';

type CareServiceModule = typeof import('../care-service');

const careService = await tryImportPendingModule<CareServiceModule>(() => import('../care-service'));
if (!careService) {
  console.warn('[Rotation R0] lib/garment-care/care-service.ts does not exist yet — skipping care-service.rotation-r0.test.ts.');
}

async function seedSuit(db: TestDb) {
  const now = new Date();
  return createClosetItem({ id: 'item-grey-suit', title: 'Grey Suit', category: 'Suit', savedAt: now, createdAt: now, updatedAt: now } as never, db);
}

describe.skipIf(!careService)('care-service (Rotation R0, Workstream D scenarios 6, 7, 8, 11)', () => {
  it('scenario 6: a suit needing care at its category threshold (3 wears) is flagged; one below it is not', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    for (let i = 0; i < 2; i++) await careService!.recordWear(suit.id, db);
    expect(await careService!.needsCare(suit.id, db)).toBe(false);
    await careService!.recordWear(suit.id, db);
    expect(await careService!.needsCare(suit.id, db)).toBe(true);
  });

  it('scenario 6b: a per-garment wearsBeforeCleanOverride takes precedence over the category default', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    await careService!.setCareOverride(suit.id, { wearsBeforeCleanOverride: 1 }, db);
    await careService!.recordWear(suit.id, db);
    expect(await careService!.needsCare(suit.id, db)).toBe(true); // would be false at the category default of 3
  });

  it('scenario 7: home laundry followed by professional pressing are two independent sequential care_tasks, per ROTATION_DATA_MODEL.md §5.4', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const laundryTask = await careService!.queueCareTask(suit.id, 'home-laundry', db);
    await careService!.completeCareTask(laundryTask.id, db);
    const pressTask = await careService!.queueCareTask(suit.id, 'professional-press', db);
    await careService!.completeCareTask(pressTask.id, db);
    expect(laundryTask.id).not.toBe(pressTask.id);
    const history = await careService!.getCareTaskHistory(suit.id, db);
    expect(history.map((t: { taskType: string }) => t.taskType)).toEqual(['home-laundry', 'professional-press']);
  });

  it('scenario 8: a completed steam-care task does NOT reset wearsSinceClean; a completed dry-clean task does', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    await careService!.recordWear(suit.id, db);
    await careService!.recordWear(suit.id, db);
    const steamTask = await careService!.queueCareTask(suit.id, 'home-steam', db);
    await careService!.completeCareTask(steamTask.id, db);
    expect(await careService!.getWearsSinceClean(suit.id, db)).toBe(2); // unchanged

    const dryCleanTask = await careService!.queueCareTask(suit.id, 'professional-dry-clean', db);
    await careService!.completeCareTask(dryCleanTask.id, db);
    expect(await careService!.getWearsSinceClean(suit.id, db)).toBe(0); // reset
  });

  it('scenario 11a: a batch where every task completes by the expected return date rolls up to "returned"', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const batch = await careService!.createProfessionalCareBatch({ pickupDate: '2026-12-22' }, db);
    const task = await careService!.queueCareTask(suit.id, 'professional-dry-clean', db, { batchId: batch.id });
    await careService!.completeCareTask(task.id, db);
    expect((await careService!.getBatch(batch.id, db))?.status).toBe('returned');
  });

  it('scenario 11b: a batch with some tasks still in progress past the expected return date rolls up to "partially-returned"', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const shirtId = 'item-white-shirt';
    await createClosetItem({ id: shirtId, title: 'White Shirt', category: 'Shirt', savedAt: new Date(), createdAt: new Date(), updatedAt: new Date() } as never, db);
    const batch = await careService!.createProfessionalCareBatch({ pickupDate: '2026-12-22' }, db);
    const doneTask = await careService!.queueCareTask(suit.id, 'professional-dry-clean', db, { batchId: batch.id });
    await careService!.completeCareTask(doneTask.id, db);
    await careService!.queueCareTask(shirtId, 'professional-press', db, { batchId: batch.id }); // left in-progress
    await careService!.reconcilePastDueBatches('2026-12-27', db); // past the expected return date
    expect((await careService!.getBatch(batch.id, db))?.status).toBe('partially-returned');
  });

  it('scenario 11c: an early return (before the expected date) is recorded as a normal completion, not flagged delayed', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const batch = await careService!.createProfessionalCareBatch({ pickupDate: '2026-12-22' }, db); // expected return 2026-12-26
    const task = await careService!.queueCareTask(suit.id, 'professional-dry-clean', db, { batchId: batch.id });
    await careService!.completeCareTask(task.id, db, { completedOn: '2026-12-24' });
    expect((await careService!.getBatch(batch.id, db))?.returnNote).not.toMatch(/delay/i);
  });

  it('scenario 11d: a delayed return (reconciled well past the expected date, still queued) is flagged delayed, not silently assumed returned', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const batch = await careService!.createProfessionalCareBatch({ pickupDate: '2026-12-08' }, db); // expected return 2026-12-12
    await careService!.queueCareTask(suit.id, 'professional-dry-clean', db, { batchId: batch.id });
    await careService!.reconcilePastDueBatches('2026-12-20', db); // 8 days past expected return, still queued
    const result = await careService!.getBatch(batch.id, db);
    expect(result?.status).toBe('delayed');
  });
});
